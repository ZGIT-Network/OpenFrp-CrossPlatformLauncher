use base64::Engine; // for URL_SAFE_NO_PAD.encode()/decode()
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::command;

// 纯 Rust：X25519 + XSalsa20-Poly1305
use crypto_box::{PublicKey as BoxPublicKey, SalsaBox, SecretKey as BoxSecretKey};
use rand_core::OsRng;
use x25519_dalek::{PublicKey as X25519Public, StaticSecret as X25519Secret};
use xsalsa20poly1305::aead::Aead;

const AUTH_WAIT: Duration = Duration::from_secs(300);
struct PendingLogin {
    key: X25519Secret,
    expires_at: Instant,
    cancel: Option<tokio::sync::oneshot::Sender<()>>,
}
static PENDING_LOGINS: Lazy<Mutex<HashMap<String, PendingLogin>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

#[derive(Serialize, Deserialize)]
pub struct RequestLoginResp {
    pub code: i32,
    pub msg: String,
    pub data: Option<RequestLoginData>,
}

#[derive(Serialize, Deserialize)]
pub struct RequestLoginData {
    pub authorization_url: String,
    pub request_uuid: String,
}

#[derive(Serialize, Deserialize)]
pub struct PollLoginResp {
    pub code: i32,
    pub msg: String,
    pub data: Option<PollLoginData>,
}

#[derive(Serialize, Deserialize)]
pub struct PollLoginData {
    pub authorization_data: String,
    pub request_uuid: String,
}

fn generate_keypair() -> (X25519Secret, X25519Public) {
    let sk = X25519Secret::random_from_rng(OsRng);
    let pk = X25519Public::from(&sk);
    (sk, pk)
}

fn b64_urlsafe_padded(data: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE.encode(data)
}

fn b64_decode_any(s: &str) -> Result<Vec<u8>, String> {
    // 依次尝试 URL_SAFE(padded), STANDARD(padded), URL_SAFE(no pad), STANDARD(no pad)
    if let Ok(v) = base64::engine::general_purpose::URL_SAFE.decode(s) {
        return Ok(v);
    }
    if let Ok(v) = base64::engine::general_purpose::STANDARD.decode(s) {
        return Ok(v);
    }
    // 手动补齐 padding
    let mut with_pad = s.to_string();
    while with_pad.len() % 4 != 0 {
        with_pad.push('=');
    }
    if let Ok(v) = base64::engine::general_purpose::URL_SAFE.decode(&with_pad) {
        return Ok(v);
    }
    if let Ok(v) = base64::engine::general_purpose::STANDARD.decode(&with_pad) {
        return Ok(v);
    }
    Err("base64 解码失败".into())
}

#[command]
pub async fn argo_request_login() -> Result<RequestLoginData, String> {
    let (sk, pk) = generate_keypair();
    let public_key_b64 = b64_urlsafe_padded(pk.as_bytes());

    let client = crate::api_proxy::client_builder(10)
        .https_only(true)
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .post("https://access.openfrp.net/argoAccess/requestLogin")
        .json(&serde_json::json!({"public_key": public_key_b64}))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().as_u16() == 429 {
        return Err("请求过于频繁 (429)".into());
    }

    if !resp.status().is_success() {
        return Err(format!("请求授权失败: HTTP {}", resp.status()));
    }
    let body: RequestLoginResp = resp.json().await.map_err(|e| e.to_string())?;
    if body.code != 200 {
        return Err(format!("请求授权失败: {}", body.msg));
    }
    let data = body.data.ok_or_else(|| "响应缺少 data".to_string())?;
    let mut pending = PENDING_LOGINS.lock().unwrap();
    pending.retain(|_, entry| entry.expires_at > Instant::now());
    if data.request_uuid.trim().is_empty() || pending.contains_key(&data.request_uuid) {
        return Err("无效或重复的授权请求".into());
    }
    pending.insert(
        data.request_uuid.clone(),
        PendingLogin {
            key: sk,
            expires_at: Instant::now() + AUTH_WAIT,
            cancel: None,
        },
    );
    Ok(data)
}

async fn poll_login(
    client: &reqwest::Client,
    request_uuid: &str,
    sk: &X25519Secret,
) -> Result<Option<String>, String> {
    let resp = match client
        .get("https://access.openfrp.net/argoAccess/pollLogin")
        .query(&[("request_uuid", request_uuid)])
        .send()
        .await
    {
        Ok(resp) => resp,
        Err(e) if e.is_connect() || e.is_timeout() => return Ok(None),
        Err(e) => return Err(e.without_url().to_string()),
    };
    read_poll_response(resp, request_uuid, sk).await
}

async fn read_poll_response(
    resp: reqwest::Response,
    request_uuid: &str,
    sk: &X25519Secret,
) -> Result<Option<String>, String> {
    let status = resp.status();
    if matches!(status.as_u16(), 204 | 429) || status.is_server_error() {
        return Ok(None);
    }
    if !status.is_success() {
        return Err(format!("轮询失败: HTTP {status}"));
    }

    let server_pk = resp
        .headers()
        .get("x-request-public-key")
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    let body: PollLoginResp = match resp.json().await {
        Ok(body) => body,
        Err(error) if error.is_timeout() || error.is_body() => return Ok(None),
        Err(error) => return Err(error.without_url().to_string()),
    };
    if matches!(body.code, 204 | 429) {
        return Ok(None);
    }
    if body.code != 200 {
        return Err(format!("轮询失败: {}", body.msg));
    }
    let data = body.data.ok_or("响应缺少 data")?;
    if data.request_uuid != request_uuid {
        return Err("授权请求不匹配".into());
    }
    // 服务器公钥
    let server_pk_bytes = b64_decode_any(&server_pk.ok_or("缺少服务器公钥")?)?;
    if server_pk_bytes.len() != 32 {
        return Err("服务器公钥长度错误".into());
    }
    let mut pk_arr = [0u8; 32];
    pk_arr.copy_from_slice(&server_pk_bytes);
    let server_pk = X25519Public::from(pk_arr);

    // 解码 authorization_data: 前24字节为 nonce，后面为密文
    let cipher_all = b64_decode_any(&data.authorization_data)?;
    if cipher_all.len() < 24 {
        return Err("密文长度不合法".into());
    }
    let mut nonce_bytes = [0u8; 24];
    nonce_bytes.copy_from_slice(&cipher_all[..24]);
    let cipher = &cipher_all[24..];

    // 使用 NaCl box 兼容实现（Curve25519+XSalsa20-Poly1305）
    let sk_box = BoxSecretKey::from(sk.to_bytes());
    let pk_box = BoxPublicKey::from(server_pk.to_bytes());
    let sbox = SalsaBox::new(&pk_box, &sk_box);
    let plain = sbox
        .decrypt(&nonce_bytes.into(), cipher)
        .map_err(|_| "解密失败")?;
    let auth = String::from_utf8(plain).map_err(|_| "授权信息格式无效")?;
    if auth.trim().is_empty() {
        return Err("授权信息为空".into());
    }
    Ok(Some(auth))
}

#[command]
pub async fn argo_wait_authorization(request_uuid: String) -> Result<String, String> {
    let client = crate::api_proxy::client_builder(10)
        .https_only(true)
        .build()
        .map_err(|e| e.to_string())?;
    wait_for_authorization(request_uuid, &client).await
}

async fn wait_for_authorization(
    request_uuid: String,
    client: &reqwest::Client,
) -> Result<String, String> {
    let (cancel, cancelled) = tokio::sync::oneshot::channel();
    let (key, expires_at) = {
        let mut pending = PENDING_LOGINS.lock().unwrap();
        let entry = pending
            .get_mut(&request_uuid)
            .ok_or("授权请求已取消或过期")?;
        if entry.expires_at <= Instant::now() {
            pending.remove(&request_uuid);
            return Err("授权请求已过期".into());
        }
        if entry.cancel.is_some() {
            return Err("正在等待本次授权".into());
        }
        entry.cancel = Some(cancel);
        (entry.key.clone(), entry.expires_at)
    };
    // Removing the entry drops the sender, interrupting both HTTP and the retry delay.
    let result = tokio::select! {
        biased;
        _ = cancelled => return Err("用户已取消".into()),
        _ = tokio::time::sleep_until(expires_at.into()) => Err("轮询超时，未完成授权".into()),
        result = async {
            loop {
                if let Some(auth) = poll_login(client, &request_uuid, &key).await? {
                    return Ok(auth);
                }
                tokio::time::sleep(Duration::from_secs(5)).await;
            }
        } => result,
    };
    if PENDING_LOGINS
        .lock()
        .unwrap()
        .remove(&request_uuid)
        .is_some()
    {
        result
    } else {
        Err("用户已取消".into())
    }
}

#[command]
pub async fn argo_cancel_wait(request_uuid: String) -> Result<(), String> {
    PENDING_LOGINS.lock().unwrap().remove(&request_uuid);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn response(
        status: u16,
        body: serde_json::Value,
        public_key: Option<String>,
    ) -> reqwest::Response {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let addr = server.server_addr();
        let task = std::thread::spawn(move || {
            let mut reply =
                tiny_http::Response::from_string(body.to_string()).with_status_code(status);
            if let Some(key) = public_key {
                reply.add_header(
                    tiny_http::Header::from_bytes("x-request-public-key", key).unwrap(),
                );
            }
            server.recv().unwrap().respond(reply).unwrap();
        });
        let result = reqwest::Client::builder()
            .no_proxy()
            .build()
            .unwrap()
            .get(format!("http://{addr}/"))
            .send()
            .await
            .unwrap();
        task.join().unwrap();
        result
    }

    #[tokio::test]
    async fn pending_and_throttled_responses_do_not_require_a_public_key() {
        let (key, _) = generate_keypair();
        for (status, code) in [(204, 204), (429, 429), (503, 503), (200, 204), (200, 429)] {
            let reply = response(
                status,
                serde_json::json!({"code": code, "msg": "pending"}),
                None,
            )
            .await;
            assert_eq!(read_poll_response(reply, "test", &key).await.unwrap(), None);
        }
    }

    #[tokio::test]
    async fn authorization_must_match_the_pending_request() {
        let (key, public) = generate_keypair();
        let server = BoxSecretKey::generate(&mut OsRng);
        let server_key = b64_urlsafe_padded(server.public_key().as_bytes());
        let sender = SalsaBox::new(&BoxPublicKey::from(public.to_bytes()), &server);
        let nonce = [7; 24];
        let encrypted = sender
            .encrypt(&nonce.into(), b"fixture".as_slice())
            .unwrap();
        let payload = base64::engine::general_purpose::STANDARD
            .encode([nonce.as_slice(), &encrypted].concat());
        let body = serde_json::json!({
            "code": 200, "msg": "ok",
            "data": { "request_uuid": "test", "authorization_data": payload }
        });
        let reply = response(200, body.clone(), Some(server_key.clone())).await;
        assert!(read_poll_response(reply, "different", &key).await.is_err());
        let reply = response(200, body, Some(server_key)).await;
        assert_eq!(
            read_poll_response(reply, "test", &key)
                .await
                .unwrap()
                .as_deref(),
            Some("fixture")
        );
    }

    #[tokio::test]
    async fn expired_and_cancelled_logins_release_the_pending_request() {
        let id = "expired".to_string();
        PENDING_LOGINS.lock().unwrap().insert(
            id.clone(),
            PendingLogin {
                key: generate_keypair().0,
                expires_at: Instant::now(),
                cancel: None,
            },
        );
        let client = reqwest::Client::new();
        assert!(wait_for_authorization(id.clone(), &client).await.is_err());
        assert!(!PENDING_LOGINS.lock().unwrap().contains_key(&id));

        let (tx, rx) = tokio::sync::oneshot::channel();
        PENDING_LOGINS.lock().unwrap().insert(
            id.clone(),
            PendingLogin {
                key: generate_keypair().0,
                expires_at: Instant::now() + AUTH_WAIT,
                cancel: Some(tx),
            },
        );
        assert!(wait_for_authorization(id.clone(), &client).await.is_err());
        argo_cancel_wait(id.clone()).await.unwrap();
        assert!(rx.await.is_err());
        assert!(!PENDING_LOGINS.lock().unwrap().contains_key(&id));
    }
}
