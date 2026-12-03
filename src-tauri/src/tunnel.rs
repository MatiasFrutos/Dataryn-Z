//! Túnel SSH (`ssh -N -L`) usando el cliente `ssh` del sistema, sin contraseñas interactivas.
use crate::db::Config;
use std::{net::TcpStream, process::Stdio, time::Duration};
use tokio::process::{Child, Command};

fn free_port() -> Result<u16, String> {
    let l = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    Ok(l.local_addr().map_err(|e| e.to_string())?.port())
}

/// Abre el túnel (si la configuración lo pide) y reescribe host/puerto hacia el extremo local.
pub async fn open(cfg: &mut Config) -> Result<Option<Child>, String> {
    let Some(s) = cfg.ssh.clone().filter(|s| !s.host.is_empty()) else { return Ok(None) };
    if cfg.kind != "postgres" { return Ok(None); }
    let (rh, rp) = (cfg.host.clone().unwrap_or_else(|| "localhost".into()), cfg.port.unwrap_or(5432));
    let lp = free_port()?;
    let mut cmd = Command::new("ssh");
    cmd.args(["-N", "-o", "BatchMode=yes", "-o", "ExitOnForwardFailure=yes", "-o", "StrictHostKeyChecking=accept-new", "-o", "ServerAliveInterval=30", "-o", "ConnectTimeout=10"])
        .args(["-p", &s.port.unwrap_or(22).to_string()])
        .args(["-L", &format!("127.0.0.1:{lp}:{rh}:{rp}")]);
    if let Some(k) = s.key.as_deref().filter(|k| !k.is_empty()) { cmd.args(["-i", k]); }
    cmd.arg(match s.user.as_deref().filter(|u| !u.is_empty()) { Some(u) => format!("{u}@{}", s.host), None => s.host.clone() })
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| format!("No se pudo ejecutar ssh: {e}"))?;
    for _ in 0..60 {
        if let Some(st) = child.try_wait().map_err(|e| e.to_string())? {
            let mut msg = String::new();
            if let Some(mut e) = child.stderr.take() { use tokio::io::AsyncReadExt; let _ = e.read_to_string(&mut msg).await; }
            return Err(format!("El túnel SSH terminó ({st}): {}", msg.trim()));
        }
        if TcpStream::connect_timeout(&format!("127.0.0.1:{lp}").parse().unwrap(), Duration::from_millis(200)).is_ok() {
            cfg.host = Some("127.0.0.1".into());
            cfg.port = Some(lp);
            return Ok(Some(child));
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    let _ = child.kill().await;
    Err("Tiempo de espera agotado abriendo el túnel SSH".into())
}
