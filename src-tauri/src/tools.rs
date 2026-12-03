//! Utilidades de archivos y herramientas externas (separadas para poder probarlas sin Tauri).
use crate::db::Config;
use serde::Serialize;

pub fn downloads() -> Result<std::path::PathBuf, String> {
    dirs::download_dir()
        .or_else(dirs::home_dir)
        .ok_or_else(|| "No se encontró la carpeta de descargas".to_string())
}

pub fn safe(name: &str) -> String {
    name.chars()
        .map(|c| if c.is_alphanumeric() || "._-".contains(c) { c } else { '_' })
        .collect()
}

/// Guarda un archivo (texto o base64) en Descargas, opcionalmente dentro de una
/// subcarpeta, sin sobrescribir los existentes.
pub fn save_file(name: &str, content: String, base64: bool, dir: Option<String>) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let mut folder = downloads()?;
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        folder = folder.join(safe(&d));
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    }
    let name = safe(name);
    let mut path = folder.join(&name);
    let mut n = 1;
    while path.exists() {
        path = folder.join(format!("{n}-{name}"));
        n += 1;
    }
    let bytes = if base64 {
        STANDARD.decode(content).map_err(|e| e.to_string())?
    } else {
        content.into_bytes()
    };
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[derive(Serialize)]
pub struct ToolOut {
    pub code: i32,
    pub output: String,
    pub path: Option<String>,
}

/// Ejecuta pg_dump / pg_restore / psql con la conexión dada (copias de seguridad).
/// `{out}` en los argumentos se sustituye por un archivo nuevo en Descargas y
/// `{in}` por un archivo temporal con el contenido de `input_b64`.
pub async fn pg_tool(
    tool: String,
    cfg: Config,
    args: Vec<String>,
    out_name: Option<String>,
    input_b64: Option<String>,
) -> Result<ToolOut, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    if !["pg_dump", "pg_restore", "psql"].contains(&tool.as_str()) {
        return Err("Herramienta no permitida".into());
    }
    let out_path = match out_name {
        Some(n) => {
            let (dir, name) = (downloads()?, safe(&n));
            let mut p = dir.join(&name);
            let mut i = 1;
            while p.exists() {
                p = dir.join(format!("{i}-{name}"));
                i += 1;
            }
            Some(p)
        }
        None => None,
    };
    let in_path = match input_b64 {
        Some(b) => {
            let p = std::env::temp_dir().join(format!("dataryn-{}.in", std::process::id()));
            std::fs::write(&p, STANDARD.decode(b).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
            Some(p)
        }
        None => None,
    };
    let mut full: Vec<String> = vec![
        "-h".into(), cfg.host.clone().filter(|h| !h.is_empty()).unwrap_or("localhost".into()),
        "-p".into(), cfg.port.unwrap_or(5432).to_string(),
        "-U".into(), cfg.user.clone().filter(|u| !u.is_empty()).unwrap_or("postgres".into()),
        "-d".into(), cfg.database.clone().filter(|d| !d.is_empty()).unwrap_or("postgres".into()),
    ];
    if tool == "psql" {
        full.extend(["-X", "-q", "-v", "ON_ERROR_STOP=1"].map(String::from));
    }
    for a in args {
        full.push(
            a.replace("{out}", &out_path.as_ref().map(|p| p.display().to_string()).unwrap_or_default())
                .replace("{in}", &in_path.as_ref().map(|p| p.display().to_string()).unwrap_or_default()),
        );
    }
    let (password, ssl, t2) = (cfg.password.clone().unwrap_or_default(), cfg.ssl.unwrap_or(false), tool.clone());
    let res = tokio::task::spawn_blocking(move || {
        std::process::Command::new(&t2)
            .args(&full)
            .env("PGPASSWORD", password)
            .env("PGSSLMODE", if ssl { "require" } else { "prefer" })
            .output()
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(p) = &in_path {
        let _ = std::fs::remove_file(p);
    }
    let out = res.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            format!("No se encontró «{tool}». Instala las herramientas cliente de PostgreSQL (postgresql-client).")
        } else {
            e.to_string()
        }
    })?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    Ok(ToolOut {
        code: out.status.code().unwrap_or(-1),
        output: text,
        path: out_path.filter(|p| p.exists()).map(|p| p.display().to_string()),
    })
}

#[derive(Serialize)]
pub struct SysStats {
    /// Memoria (bytes) de Dataryn y sus procesos hijos (la vista web).
    pub app_mem: u64,
    /// CPU de Dataryn y sus hijos, en % del total de la máquina.
    pub app_cpu: f32,
    pub total_mem: u64,
    pub used_mem: u64,
    pub cpu: f32,
}

/// Consumo real de la aplicación (proceso + procesos hijos) y del sistema.
/// Memoria proporcional (PSS) en bytes: no cuenta varias veces las bibliotecas compartidas entre procesos.
fn pss(pid: u32) -> Option<u64> {
    #[cfg(target_os = "linux")]
    {
        let t = std::fs::read_to_string(format!("/proc/{pid}/smaps_rollup")).ok()?;
        let kb: u64 = t.lines().find(|l| l.starts_with("Pss:"))?.split_whitespace().nth(1)?.parse().ok()?;
        return Some(kb * 1024);
    }
    #[allow(unreachable_code)]
    { let _ = pid; None }
}

pub fn sys_stats() -> SysStats {
    use std::sync::{Mutex, OnceLock};
    use sysinfo::{Pid, System};
    static SYS: OnceLock<Mutex<System>> = OnceLock::new();
    let mut s = SYS.get_or_init(|| Mutex::new(System::new())).lock().unwrap();
    s.refresh_processes();
    s.refresh_memory();
    s.refresh_cpu();
    let me = Pid::from_u32(std::process::id());
    let (mut mem, mut cpu) = (0u64, 0f32);
    for (pid, p) in s.processes() {
        let mut cur = Some(*pid);
        let mut ours = false;
        for _ in 0..8 {
            match cur {
                Some(c) if c == me => { ours = true; break; }
                Some(c) => cur = s.process(c).and_then(|x| x.parent()),
                None => break,
            }
        }
        // en Linux sysinfo también lista los hilos: se cuentan solo los procesos
        if ours && p.thread_kind().is_none() { mem += pss(pid.as_u32()).unwrap_or(p.memory()); cpu += p.cpu_usage(); }
    }
    let n = s.cpus().len().max(1) as f32;
    SysStats { app_mem: mem, app_cpu: cpu / n, total_mem: s.total_memory(), used_mem: s.used_memory(), cpu: s.global_cpu_info().cpu_usage() }
}

/// Llavero del sistema operativo (Secret Service / Keychain / Credential Manager).
pub fn secret_set(key: &str, value: &str) -> Result<(), String> {
    keyring::Entry::new("dataryn", key).map_err(|e| e.to_string())?.set_password(value).map_err(|e| e.to_string())
}
pub fn secret_get(key: &str) -> Result<Option<String>, String> {
    match keyring::Entry::new("dataryn", key).map_err(|e| e.to_string())?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
pub fn secret_del(key: &str) -> Result<(), String> {
    match keyring::Entry::new("dataryn", key).map_err(|e| e.to_string())?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
