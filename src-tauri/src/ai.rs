use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
pub struct Msg {
    role: String,
    content: String,
}

#[derive(Deserialize)]
pub struct Req {
    provider: String,
    token: Option<String>,
    model: String,
    base_url: Option<String>,
    system: String,
    messages: Vec<Msg>,
}

fn base(r: &Req, default: &str) -> String {
    r.base_url
        .as_deref()
        .filter(|b| !b.trim().is_empty())
        .unwrap_or(default)
        .trim_end_matches('/')
        .to_string()
}

pub async fn chat(r: Req) -> Result<String, String> {
    let http = reqwest::Client::new();
    let token = r.token.clone().unwrap_or_default();
    let msgs: Vec<Value> = r
        .messages
        .iter()
        .map(|m| json!({ "role": m.role, "content": m.content }))
        .collect();

    let (req, path): (reqwest::RequestBuilder, &[&str]) = match r.provider.as_str() {
        "anthropic" => (
            http.post(format!("{}/v1/messages", base(&r, "https://api.anthropic.com")))
                .header("x-api-key", &token)
                .header("anthropic-version", "2023-06-01")
                .json(&json!({
                    "model": r.model, "max_tokens": 4096,
                    "system": r.system, "messages": msgs
                })),
            &["content", "0", "text"],
        ),
        "openai" => {
            let mut all = vec![json!({ "role": "system", "content": r.system })];
            all.extend(msgs);
            (
                http.post(format!("{}/v1/chat/completions", base(&r, "https://api.openai.com")))
                    .bearer_auth(&token)
                    .json(&json!({ "model": r.model, "messages": all })),
                &["choices", "0", "message", "content"],
            )
        }
        "ollama" => {
            let mut all = vec![json!({ "role": "system", "content": r.system })];
            all.extend(msgs);
            (
                http.post(format!("{}/api/chat", base(&r, "http://localhost:11434")))
                    .json(&json!({ "model": r.model, "messages": all, "stream": false })),
                &["message", "content"],
            )
        }
        p => return Err(format!("Proveedor no soportado: {p}")),
    };

    let res = req.send().await.map_err(|e| e.to_string())?;
    let status = res.status();
    let body: Value = res.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("{status}: {body}"));
    }
    let mut v = &body;
    for k in path {
        v = match k.parse::<usize>() {
            Ok(i) => &v[i],
            Err(_) => &v[*k],
        };
    }
    v.as_str()
        .map(str::to_string)
        .ok_or_else(|| format!("Respuesta inesperada: {body}"))
}
