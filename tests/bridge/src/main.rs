// Puente de pruebas: JSON por línea en stdin/stdout sobre db.rs real.
#[path = "../../../src-tauri/src/db.rs"] mod db;
#[path = "../../../src-tauri/src/ai.rs"] mod ai;
#[path = "../../../src-tauri/src/tools.rs"] mod tools;
use std::{collections::HashMap, io::BufRead, sync::Arc};
use serde_json::{json, Value};
#[tokio::main] async fn main() {
    let mut conns: HashMap<String, Arc<db::Conn>> = HashMap::new(); let mut n = 0;
    for line in std::io::stdin().lock().lines() {
        let v: Value = serde_json::from_str(&line.unwrap()).unwrap();
        let (id, cmd, a) = (v["id"].clone(), v["cmd"].as_str().unwrap().to_string(), v["args"].clone());
        let res: Result<Value, String> = async {
            match cmd.as_str() {
                "connect" => { let c = db::Conn::open(serde_json::from_value(a["cfg"].clone()).map_err(|e| e.to_string())?).await?; n += 1; let k = format!("c{n}"); conns.insert(k.clone(), Arc::new(c)); Ok(json!(k)) }
                "disconnect" => { conns.remove(a["id"].as_str().unwrap_or("")); Ok(Value::Null) }
                "query" => { let c = conns.get(a["id"].as_str().unwrap()).ok_or("sin conexión")?.clone(); let lim = a["limit"].as_u64().unwrap_or(5000) as usize; Ok(serde_json::to_value(c.run(a["sql"].as_str().unwrap(), lim).await?).unwrap()) }
                "tables" => { let c = conns.get(a["id"].as_str().unwrap()).ok_or("sin conexión")?.clone(); Ok(serde_json::to_value(c.tables().await?).unwrap()) }
                "columns" => { let c = conns.get(a["id"].as_str().unwrap()).ok_or("sin conexión")?.clone(); Ok(serde_json::to_value(c.columns(a["schema"].as_str().unwrap(), a["table"].as_str().unwrap()).await?).unwrap()) }
                "ping" => { let c = db::Conn::open(serde_json::from_value(a["cfg"].clone()).map_err(|e| e.to_string())?).await?; Ok(json!(c.run("SELECT version()", 1).await?.first_cell())) }
                "save_file" => tools::save_file(a["name"].as_str().unwrap(), a["content"].as_str().unwrap().to_string(), a["base64"].as_bool().unwrap_or(false), a["dir"].as_str().map(String::from)).map(|p| json!(p)),
                "downloads_dir" => Ok(json!(tools::downloads()?.display().to_string())),
                "sys_stats" => Ok(serde_json::to_value(tools::sys_stats()).unwrap()),
                "pg_tool" => { let o = tools::pg_tool(a["tool"].as_str().unwrap().to_string(), serde_json::from_value(a["cfg"].clone()).map_err(|e| e.to_string())?, serde_json::from_value(a["args"].clone()).unwrap_or_default(), a["outName"].as_str().map(String::from), a["inputB64"].as_str().map(String::from)).await?; Ok(serde_json::to_value(o).unwrap()) }
                _ => Err(format!("cmd {cmd}")),
            }
        }.await;
        let out = match res { Ok(r) => json!({"id": id, "ok": r}), Err(e) => json!({"id": id, "err": e}) };
        println!("{}", out);
    }
    let _ = ai::chat;
}
