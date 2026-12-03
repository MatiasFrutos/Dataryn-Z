#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod db;
mod tools;
mod tunnel;

use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
};
use tauri::State;
use tokio::sync::Mutex;

#[derive(Default)]
struct App {
    conns: Mutex<HashMap<String, Arc<db::Conn>>>,
    tunnels: Mutex<HashMap<String, tokio::process::Child>>,
    next: AtomicU64,
}

impl App {
    async fn get(&self, id: &str) -> Result<Arc<db::Conn>, String> {
        self.conns
            .lock()
            .await
            .get(id)
            .cloned()
            .ok_or_else(|| "Conexión no encontrada".into())
    }
}

#[tauri::command]
async fn connect(app: State<'_, App>, mut cfg: db::Config) -> Result<String, String> {
    let tun = tunnel::open(&mut cfg).await?;
    let conn = db::Conn::open(cfg).await?;
    let id = format!("c{}", app.next.fetch_add(1, Ordering::Relaxed));
    if let Some(t) = tun { app.tunnels.lock().await.insert(id.clone(), t); }
    app.conns.lock().await.insert(id.clone(), Arc::new(conn));
    Ok(id)
}

/// Prueba una conexión sin guardarla; devuelve la versión del servidor.
#[tauri::command]
async fn ping(mut cfg: db::Config) -> Result<String, String> {
    let _tun = tunnel::open(&mut cfg).await?;
    let conn = db::Conn::open(cfg).await?;
    let sql = if matches!(conn, db::Conn::Pg(_)) { "SELECT version()" } else { "SELECT 'SQLite ' || sqlite_version()" };
    let r = conn.run(sql, 1).await?;
    Ok(r.first_cell())
}

#[tauri::command]
async fn disconnect(app: State<'_, App>, id: String) -> Result<(), String> {
    app.conns.lock().await.remove(&id);
    if let Some(mut t) = app.tunnels.lock().await.remove(&id) { let _ = t.kill().await; }
    Ok(())
}

#[tauri::command]
async fn query(
    app: State<'_, App>,
    id: String,
    sql: String,
    limit: Option<usize>,
) -> Result<db::QueryResult, String> {
    app.get(&id)
        .await?
        .run(&sql, limit.unwrap_or(db::MAX_ROWS))
        .await
}

#[tauri::command]
fn downloads_dir() -> Result<String, String> {
    Ok(tools::downloads()?.display().to_string())
}

#[tauri::command]
fn save_file(name: String, content: String, base64: Option<bool>, dir: Option<String>) -> Result<String, String> {
    tools::save_file(&name, content, base64.unwrap_or(false), dir)
}

#[tauri::command]
async fn pg_tool(
    tool: String,
    mut cfg: db::Config,
    args: Vec<String>,
    out_name: Option<String>,
    input_b64: Option<String>,
) -> Result<tools::ToolOut, String> {
    let _tun = tunnel::open(&mut cfg).await?;
    tools::pg_tool(tool, cfg, args, out_name, input_b64).await
}

#[tauri::command]
async fn tables(app: State<'_, App>, id: String) -> Result<Vec<db::Table>, String> {
    app.get(&id).await?.tables().await
}

#[tauri::command]
async fn columns(
    app: State<'_, App>,
    id: String,
    schema: String,
    table: String,
) -> Result<Vec<db::Column>, String> {
    app.get(&id).await?.columns(&schema, &table).await
}

#[tauri::command]
async fn ai_chat(req: ai::Req) -> Result<String, String> {
    ai::chat(req).await
}

#[tauri::command]
async fn secret_set(key: String, value: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || tools::secret_set(&key, &value)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn secret_get(key: String) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || tools::secret_get(&key)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn secret_del(key: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || tools::secret_del(&key)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn sys_stats() -> tools::SysStats {
    tools::sys_stats()
}

fn main() {
    tauri::Builder::default()
        .manage(App::default())
        .setup(|app| {
            // Linux: WebKitGTK con caché mínima («visor de documentos») para consumir menos RAM
            #[cfg(target_os = "linux")]
            {
                use tauri::Manager;
                for w in app.webview_windows().values() {
                    let _ = w.with_webview(|wv| {
                        use webkit2gtk::{CacheModel, WebContextExt, WebViewExt};
                        if let Some(ctx) = wv.inner().context() {
                            ctx.set_cache_model(CacheModel::DocumentViewer);
                        }
                    });
                }
            }
            #[cfg(not(target_os = "linux"))]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            connect, ping, pg_tool, disconnect, query, save_file, downloads_dir, tables, columns, ai_chat, sys_stats, secret_set, secret_get, secret_del
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Dataryn");
}
