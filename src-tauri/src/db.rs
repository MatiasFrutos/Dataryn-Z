use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio_postgres::SimpleQueryMessage;

pub const MAX_ROWS: usize = 5000;

fn e2s<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[derive(Deserialize, Clone)]
pub struct Config {
    pub kind: String,
    pub host: Option<String>,
    pub port: Option<u16>,
    pub user: Option<String>,
    pub password: Option<String>,
    pub database: Option<String>,
    pub ssl: Option<bool>,
    pub path: Option<String>,
    #[serde(default)]
    pub ssh: Option<Ssh>,
}

#[derive(Deserialize, Clone)]
pub struct Ssh {
    pub host: String,
    pub port: Option<u16>,
    pub user: Option<String>,
    pub key: Option<String>,
}

pub enum Conn {
    Pg(tokio_postgres::Client),
    Sqlite(Arc<Mutex<rusqlite::Connection>>),
}

#[derive(Serialize, Default)]
pub struct QueryResult {
    columns: Vec<String>,
    rows: Vec<Vec<Value>>,
    affected: Option<u64>,
    truncated: bool,
    ms: u128,
}

#[derive(Serialize)]
pub struct Table {
    schema: String,
    name: String,
    kind: String,
}

#[derive(Serialize)]
pub struct Column {
    name: String,
    data_type: String,
    nullable: bool,
    pk: bool,
}

fn s(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        o => o.to_string(),
    }
}

fn lit(v: &str) -> String {
    format!("'{}'", v.replace('\'', "''"))
}

fn pg_err(e: &tokio_postgres::Error) -> String {
    match e.as_db_error() {
        Some(d) => d.message().to_string(),
        None => e.to_string(),
    }
}

impl QueryResult {
    pub fn first_cell(&self) -> String {
        self.rows.first().and_then(|r| r.first()).map(s).unwrap_or_default()
    }
}

impl Conn {
    pub async fn open(c: Config) -> Result<Conn, String> {
        match c.kind.as_str() {
            "sqlite" => {
                let path = c
                    .path
                    .filter(|p| !p.is_empty())
                    .ok_or("Falta la ruta del archivo")?;
                let conn = tokio::task::spawn_blocking(move || rusqlite::Connection::open(path))
                    .await
                    .map_err(e2s)?
                    .map_err(e2s)?;
                Ok(Conn::Sqlite(Arc::new(Mutex::new(conn))))
            }
            "postgres" => {
                let mut cfg = tokio_postgres::Config::new();
                cfg.host(c.host.as_deref().filter(|h| !h.is_empty()).unwrap_or("localhost"))
                    .port(c.port.unwrap_or(5432))
                    .user(c.user.as_deref().filter(|u| !u.is_empty()).unwrap_or("postgres"))
                    .dbname(c.database.as_deref().filter(|d| !d.is_empty()).unwrap_or("postgres"))
                    .connect_timeout(Duration::from_secs(10));
                if let Some(p) = c.password {
                    cfg.password(p);
                }
                let client = if c.ssl.unwrap_or(false) {
                    let tls = native_tls::TlsConnector::new().map_err(e2s)?;
                    let tls = postgres_native_tls::MakeTlsConnector::new(tls);
                    let (client, conn) = cfg.connect(tls).await.map_err(|e| pg_err(&e))?;
                    tokio::spawn(conn);
                    client
                } else {
                    let (client, conn) = cfg
                        .connect(tokio_postgres::NoTls)
                        .await
                        .map_err(|e| pg_err(&e))?;
                    tokio::spawn(conn);
                    client
                };
                Ok(Conn::Pg(client))
            }
            k => Err(format!("Motor no soportado: {k}")),
        }
    }

    pub async fn run(&self, sql: &str, max_rows: usize) -> Result<QueryResult, String> {
        let t = Instant::now();
        let mut r = match self {
            Conn::Pg(c) => run_pg(c, sql, max_rows).await?,
            Conn::Sqlite(m) => {
                let m = m.clone();
                let sql = sql.to_string();
                tokio::task::spawn_blocking(move || {
                    let g = m.lock().map_err(|_| "Conexión bloqueada".to_string())?;
                    run_sqlite(&g, &sql, max_rows)
                })
                .await
                .map_err(e2s)??
            }
        };
        r.ms = t.elapsed().as_millis();
        Ok(r)
    }

    pub async fn tables(&self) -> Result<Vec<Table>, String> {
        let sql = match self {
            Conn::Pg(_) => "SELECT table_schema, table_name, table_type FROM information_schema.tables \
                            WHERE table_schema NOT IN ('pg_catalog','information_schema') \
                            ORDER BY 1, 2",
            Conn::Sqlite(_) => "SELECT 'main', name, type FROM sqlite_master \
                                WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
        };
        let r = self.run(sql, MAX_ROWS).await?;
        Ok(r.rows
            .iter()
            .map(|row| {
                let k = s(&row[2]);
                Table {
                    schema: s(&row[0]),
                    name: s(&row[1]),
                    kind: if k.to_uppercase().contains("VIEW") { "view" } else { "table" }.into(),
                }
            })
            .collect())
    }

    pub async fn columns(&self, schema: &str, table: &str) -> Result<Vec<Column>, String> {
        match self {
            Conn::Pg(_) => {
                let sql = format!(
                    "SELECT c.column_name, c.data_type, c.is_nullable, \
                     EXISTS (SELECT 1 FROM information_schema.key_column_usage k \
                       JOIN information_schema.table_constraints t \
                         ON k.constraint_name = t.constraint_name AND k.table_schema = t.table_schema \
                      WHERE t.constraint_type = 'PRIMARY KEY' AND k.table_schema = c.table_schema \
                        AND k.table_name = c.table_name AND k.column_name = c.column_name) \
                     FROM information_schema.columns c \
                     WHERE c.table_schema = {} AND c.table_name = {} ORDER BY c.ordinal_position",
                    lit(schema),
                    lit(table)
                );
                let r = self.run(&sql, MAX_ROWS).await?;
                Ok(r.rows
                    .iter()
                    .map(|x| Column {
                        name: s(&x[0]),
                        data_type: s(&x[1]),
                        nullable: s(&x[2]) == "YES",
                        pk: s(&x[3]) == "t",
                    })
                    .collect())
            }
            Conn::Sqlite(_) => {
                let r = self.run(&format!("PRAGMA table_info({})", lit(table)), MAX_ROWS).await?;
                Ok(r.rows
                    .iter()
                    .map(|x| Column {
                        name: s(&x[1]),
                        data_type: s(&x[2]),
                        nullable: s(&x[3]) != "1",
                        pk: s(&x[5]) != "0",
                    })
                    .collect())
            }
        }
    }
}

async fn run_pg(c: &tokio_postgres::Client, sql: &str, max_rows: usize) -> Result<QueryResult, String> {
    let msgs = c.simple_query(sql).await.map_err(|e| pg_err(&e))?;
    let mut r = QueryResult::default();
    for m in msgs {
        match m {
            SimpleQueryMessage::RowDescription(cols) => {
                r = QueryResult::default();
                r.columns = cols.iter().map(|c| c.name().to_string()).collect();
            }
            SimpleQueryMessage::Row(row) => {
                if r.columns.is_empty() {
                    r.columns = row.columns().iter().map(|c| c.name().to_string()).collect();
                }
                if r.rows.len() < max_rows {
                    r.rows.push(
                        (0..row.len())
                            .map(|i| row.get(i).map_or(Value::Null, |v| Value::String(v.into())))
                            .collect(),
                    );
                } else {
                    r.truncated = true;
                }
            }
            SimpleQueryMessage::CommandComplete(n) => {
                if r.columns.is_empty() {
                    r.affected = Some(n);
                }
            }
            _ => {}
        }
    }
    Ok(r)
}

fn run_sqlite(c: &rusqlite::Connection, sql: &str, max_rows: usize) -> Result<QueryResult, String> {
    use rusqlite::types::ValueRef;
    // Batch permite ejecutar varias sentencias; se devuelve el resultado de la última.
    let mut batch = rusqlite::Batch::new(c, sql);
    let mut r = QueryResult::default();
    while let Some(mut st) = batch.next().map_err(e2s)? {
        let n = st.column_count();
        r = QueryResult::default();
        if n == 0 {
            r.affected = Some(st.execute([]).map_err(e2s)? as u64);
            continue;
        }
        r.columns = st.column_names().iter().map(|c| c.to_string()).collect();
        let mut rows = st.query([]).map_err(e2s)?;
        while let Some(row) = rows.next().map_err(e2s)? {
            if r.rows.len() >= max_rows {
                r.truncated = true;
                break;
            }
            let mut v = Vec::with_capacity(n);
            for i in 0..n {
                v.push(match row.get_ref(i).map_err(e2s)? {
                    ValueRef::Null => Value::Null,
                    ValueRef::Integer(x) if x.abs() > 9_007_199_254_740_991 => Value::String(x.to_string()),
                    ValueRef::Integer(x) => json!(x),
                    ValueRef::Real(f) => json!(f),
                    ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into()),
                    ValueRef::Blob(b) => Value::String(format!("<blob {} bytes>", b.len())),
                });
            }
            r.rows.push(v);
        }
    }
    Ok(r)
}
