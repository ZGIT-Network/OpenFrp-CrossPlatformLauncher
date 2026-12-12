use crate::api_proxy::OPENFRP_API_BASES;
use crate::web_session::{self, WebSession};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand_core::{OsRng, RngCore};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use std::net::TcpListener;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tiny_http::{Header, Method, Response, Server};
use tokio::sync::oneshot;

struct ReservedAttempt {
    id: String,
    _cancel_on_drop: oneshot::Sender<()>,
    pending: Option<oneshot::Receiver<()>>,
}

#[derive(Default)]
pub struct OAuthAttempt(Mutex<Option<ReservedAttempt>>);

impl OAuthAttempt {
    fn begin(&self) -> String {
        let mut random = [0; 24];
        OsRng.fill_bytes(&mut random);
        let id = URL_SAFE_NO_PAD.encode(random);
        let (cancel, pending) = oneshot::channel();
        *self.0.lock().unwrap() = Some(ReservedAttempt {
            id: id.clone(),
            _cancel_on_drop: cancel,
            pending: Some(pending),
        });
        id
    }

    fn claim(&self, id: &str) -> Option<oneshot::Receiver<()>> {
        let mut current = self.0.lock().unwrap();
        current
            .as_mut()
            .filter(|attempt| attempt.id == id)?
            .pending
            .take()
    }

    fn is_current(&self, id: &str) -> bool {
        self.0
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|attempt| attempt.id == id)
    }

    fn finish(&self, id: &str) -> bool {
        let mut current = self.0.lock().unwrap();
        if current.as_ref().is_some_and(|attempt| attempt.id == id) {
            current.take();
            true
        } else {
            false
        }
    }
}

#[derive(Deserialize)]
struct LoginResponse {
    flag: bool,
    msg: Option<String>,
    data: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginAttempt {
    attempt_id: String,
    login_url: Url,
}

#[derive(Serialize)]
pub struct OAuthResponse {
    authorization: String,
    flag: bool,
    msg: String,
}

fn single_param(url: &Url, name: &str) -> Option<String> {
    let mut values = url.query_pairs().filter(|(key, _)| key == name);
    let (_, value) = values.next()?;
    (!value.trim().is_empty() && values.next().is_none()).then(|| value.into_owned())
}

fn login_state(url: &Url, redirect: &str) -> Option<String> {
    if url.scheme() != "https"
        || !matches!(url.host_str(), Some("account.naids.com" | "openid.17a.ink"))
        || single_param(url, "redirect_uri")? != redirect
    {
        return None;
    }
    single_param(url, "state")
}

fn callback_code(url: &Url, expected_state: &str) -> Result<String, String> {
    if single_param(url, "state").as_deref() != Some(expected_state) {
        return Err("登录回调与本次请求不匹配，请重新登录".into());
    }
    if url.query_pairs().any(|(key, _)| key == "error") {
        return Err("Natayark ID 未完成授权，请重试".into());
    }
    single_param(url, "code").ok_or_else(|| "登录回调缺少有效授权码".into())
}

async fn login_url(client: &Client, redirect: &str) -> Result<(Url, String, &'static str), String> {
    let mut last_error = "无法获取 Natayark ID 登录地址".to_string();
    for base in OPENFRP_API_BASES {
        let result = async {
            client
                .get(format!("{base}/oauth2/login"))
                .query(&[("redirect_url", redirect)])
                .send()
                .await?
                .error_for_status()?
                .json::<LoginResponse>()
                .await
        }
        .await;
        match result {
            Ok(response) if response.flag => {
                let url = response
                    .data
                    .as_deref()
                    .and_then(|url| Url::parse(url).ok());
                if let Some(url) = url {
                    if let Some(state) = login_state(&url, redirect) {
                        return Ok((url, state, base));
                    }
                }
                last_error = "登录地址、回调地址或授权状态无效".into();
            }
            Ok(response) => last_error = response.msg.unwrap_or(last_error),
            Err(error) => last_error = format!("获取登录地址失败: {}", error.without_url()),
        }
    }
    Err(last_error)
}

async fn exchange_code(
    client: &Client,
    bases: &[&str],
    code: &str,
    callback_param: (&str, &str),
) -> Result<(Option<String>, String), String> {
    for (index, base) in bases.iter().enumerate() {
        let response = match client
            .post(format!("{base}/oauth2/callback"))
            .query(&[("code", code), callback_param])
            .send()
            .await
        {
            Ok(response) => response,
            Err(error) if error.is_connect() && index + 1 < bases.len() => continue,
            Err(error) => return Err(format!("请求登录服务失败: {}", error.without_url())),
        };
        let status = response.status();
        let authorization = response
            .headers()
            .get(reqwest::header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        let body = response
            .json::<serde_json::Value>()
            .await
            .map_err(|_| format!("登录服务返回了无效响应 (HTTP {status})"))?;
        if !status.is_success() || body["flag"].as_bool() != Some(true) {
            return Err(format!(
                "授权回调失败：{}",
                body["msg"].as_str().unwrap_or("请稍后重试")
            ));
        }
        return Ok((
            authorization,
            body["msg"].as_str().unwrap_or("登录成功").to_string(),
        ));
    }
    Err("无法连接登录服务".into())
}

#[tauri::command]
pub async fn oauth_callback(code: String) -> Result<OAuthResponse, String> {
    const LEGACY_REDIRECT: &str = "https://staticassets.naids.com/ofcpl_login";
    let (authorization, msg) = exchange_code(
        &web_session::client(Default::default())?,
        &OPENFRP_API_BASES,
        &code,
        ("redirect_url", LEGACY_REDIRECT),
    )
    .await?;
    Ok(OAuthResponse {
        authorization: authorization.ok_or("旧版授权链接已失效，请在设置中重新登录")?,
        flag: true,
        msg,
    })
}

#[tauri::command]
pub fn begin_local_oauth_login<R: Runtime>(app: AppHandle<R>) -> String {
    app.state::<OAuthAttempt>().begin()
}

#[tauri::command]
pub async fn start_local_oauth_server<R: Runtime>(
    app: AppHandle<R>,
    attempt_id: String,
) -> Result<LoginAttempt, String> {
    let canceled = app
        .state::<OAuthAttempt>()
        .claim(&attempt_id)
        .ok_or("登录请求已结束")?;
    let result = serve_local_oauth_callback(app.clone(), attempt_id.clone(), canceled).await;
    if result.is_err() {
        app.state::<OAuthAttempt>().finish(&attempt_id);
    }
    result
}

async fn serve_local_oauth_callback<R: Runtime>(
    app: AppHandle<R>,
    id: String,
    mut canceled: oneshot::Receiver<()>,
) -> Result<LoginAttempt, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    let path = format!("/oauth_callback/{id}");
    let local = format!(
        "http://{}",
        listener.local_addr().map_err(|error| error.to_string())?
    );
    let redirect = format!("{local}{path}");
    let jar = std::sync::Arc::new(reqwest_cookie_store::CookieStoreMutex::default());
    let client = web_session::client(jar.clone())?;
    let (login_url, state, base) = tokio::select! {
        biased;
        _ = &mut canceled => return Err("登录已取消".into()),
        result = login_url(&client, &redirect) => result?,
    };
    let server = Server::from_listener(listener, None).map_err(|error| error.to_string())?;
    let attempt_id = id.clone();

    std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(600);
        loop {
            if !app.state::<OAuthAttempt>().is_current(&id) {
                return;
            }
            if Instant::now() >= deadline {
                finish(&app, &id, Err("等待登录超时，请重新登录".to_string()));
                return;
            }
            let request = match server.recv_timeout(Duration::from_millis(250)) {
                Ok(Some(request)) => request,
                Ok(None) => continue,
                Err(_) => {
                    finish(&app, &id, Err("本地登录回调服务已关闭".to_string()));
                    return;
                }
            };
            let (route, query) = request.url().split_once('?').unwrap_or((request.url(), ""));
            if request.method() != &Method::Get || route != path {
                let _ = request.respond(Response::from_string("Not Found").with_status_code(404));
                continue;
            }
            let code = Url::parse(&format!("{redirect}?{query}"))
                .map_err(|_| "登录回调地址无效".to_string())
                .and_then(|callback| callback_code(&callback, &state));
            let page = include_str!("../../src/login.html")
                .replace("{{result}}", if code.is_ok() { "ok" } else { "error" })
                .replace(
                    "{{status}}",
                    if code.is_ok() {
                        "授权信息已收到"
                    } else {
                        "授权未完成"
                    },
                )
                .replace(
                    "{{tip}}",
                    if code.is_ok() {
                        "授权信息已发送至 OpenFrp Cross Platform Launcher。<br/>请返回启动器查看登录结果，之后可安全关闭本窗口。"
                    } else {
                        "请返回启动器重新登录，或改用 Argo 授权。"
                    },
                );
            let _ = request.respond(
                Response::from_string(page)
                    .with_header(
                        Header::from_bytes("Content-Type", "text/html; charset=utf-8").unwrap(),
                    )
                    .with_header(Header::from_bytes("Cache-Control", "no-store").unwrap())
                    .with_header(Header::from_bytes("Referrer-Policy", "no-referrer").unwrap()),
            );
            tauri::async_runtime::spawn(async move {
                if !app.state::<OAuthAttempt>().is_current(&id) {
                    return;
                }
                let result = match code {
                    Err(error) => Err(error),
                    Ok(code) => tokio::select! {
                        biased;
                        _ = &mut canceled => return,
                        result = exchange_code(&client, std::slice::from_ref(&base), &code, ("state", &state)) => {
                            result.map(|_| {
                                let mut random = [0; 24];
                                OsRng.fill_bytes(&mut random);
                                WebSession { id: URL_SAFE_NO_PAD.encode(random), base, jar }
                            })
                        },
                    },
                };
                finish(&app, &id, result);
            });
            return;
        }
    });
    Ok(LoginAttempt {
        attempt_id,
        login_url,
    })
}

fn finish<R: Runtime>(app: &AppHandle<R>, id: &str, result: Result<WebSession, String>) {
    if app.state::<OAuthAttempt>().finish(id) {
        let payload = match result {
            Ok(session) => {
                let session_id = session.id.clone();
                session.register();
                serde_json::json!({"attemptId": id, "flag": true, "sessionId": session_id})
            }
            Err(msg) => serde_json::json!({"attemptId": id, "flag": false, "msg": msg}),
        };
        let _ = app.emit_to("main", "oauth-auth", payload);
    }
}

#[tauri::command]
pub fn cancel_local_oauth_server<R: Runtime>(app: AppHandle<R>, attempt_id: String) {
    app.state::<OAuthAttempt>().finish(&attempt_id);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn callback_and_profile_share_rotated_http_only_cookie_without_authorization() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let base = format!("http://{}", server.server_addr());
        let fixture = std::thread::spawn(move || {
            for (path, expected, next) in [
                ("/oauth2/login", None, "pending"),
                (
                    "/oauth2/callback?code=test&state=fixture",
                    Some("authorization=pending"),
                    "authenticated",
                ),
                (
                    "/frp/api/getUserInfo",
                    Some("authorization=authenticated"),
                    "refreshed",
                ),
            ] {
                let request = server
                    .recv_timeout(Duration::from_secs(5))
                    .unwrap()
                    .unwrap();
                assert_eq!(request.url(), path);
                assert!(!request
                    .headers()
                    .iter()
                    .any(|h| h.field.equiv("Authorization")));
                let cookie = request.headers().iter().find(|h| h.field.equiv("Cookie"));
                assert_eq!(cookie.map(|h| h.value.as_str()), expected);
                request
                    .respond(
                        Response::from_string(r#"{"flag":true,"data":{"id":42}}"#).with_header(
                            Header::from_bytes(
                                "Set-Cookie",
                                format!("authorization={next}; HttpOnly; Path=/"),
                            )
                            .unwrap(),
                        ),
                    )
                    .unwrap();
            }
        });
        let jar = std::sync::Arc::new(reqwest_cookie_store::CookieStoreMutex::default());
        let make_client = || {
            Client::builder()
                .no_proxy()
                .cookie_provider(jar.clone())
                .build()
                .unwrap()
        };
        let client = make_client();
        client
            .get(format!("{base}/oauth2/login"))
            .send()
            .await
            .unwrap();
        let (header, _) = exchange_code(&client, &[&base], "test", ("state", "fixture"))
            .await
            .unwrap();
        assert!(header.is_none());
        let profile = make_client()
            .post(format!("{base}/frp/api/getUserInfo"))
            .send()
            .await
            .unwrap()
            .json::<serde_json::Value>()
            .await
            .unwrap();
        assert_eq!(profile["data"]["id"], 42);
        fixture.join().unwrap();
    }

    #[test]
    fn gateway_binds_state_to_the_requested_redirect() {
        let redirect = "http://127.0.0.1:1234/oauth_callback/try";
        let mut url = Url::parse("https://account.naids.com/authorize").unwrap();
        url.query_pairs_mut().append_pair("redirect_uri", redirect);
        assert_eq!(login_state(&url, redirect), None);
        url.query_pairs_mut().append_pair("state", "abc+def");
        assert_eq!(login_state(&url, redirect).as_deref(), Some("abc+def"));
        assert_eq!(login_state(&url, "http://localhost/other"), None);
        url.set_host(Some("example.com")).unwrap();
        assert_eq!(login_state(&url, redirect), None);
    }

    #[test]
    fn callback_requires_one_matching_state_and_one_code() {
        let parse = |query: &str| {
            let url = Url::parse(&format!("http://127.0.0.1/login?{query}")).unwrap();
            callback_code(&url, "a+b")
        };
        assert_eq!(parse("state=a%2Bb&code=42").unwrap(), "42");
        for query in [
            "code=42",
            "state=old&code=42",
            "state=a%2Bb&state=a%2Bb&code=42",
            "state=a%2Bb&code=42&code=43",
            "state=a%2Bb&code=",
            "state=a%2Bb&code=42&error=denied",
        ] {
            assert!(parse(query).is_err());
        }
    }

    #[test]
    fn replacing_an_attempt_cancels_it_without_affecting_the_retry() {
        let attempts = OAuthAttempt::default();
        let first = attempts.begin();
        let mut first_canceled = attempts.claim(&first).unwrap();
        assert!(attempts.claim(&first).is_none());

        let retry = attempts.begin();
        assert!(matches!(
            first_canceled.try_recv(),
            Err(oneshot::error::TryRecvError::Closed)
        ));
        assert!(!attempts.finish(&first));
        assert!(attempts.is_current(&retry));
        let mut retry_canceled = attempts.claim(&retry).unwrap();
        assert!(matches!(
            retry_canceled.try_recv(),
            Err(oneshot::error::TryRecvError::Empty)
        ));
        assert!(attempts.finish(&retry));
        assert!(matches!(
            retry_canceled.try_recv(),
            Err(oneshot::error::TryRecvError::Closed)
        ));
    }

    #[test]
    fn a_canceled_reservation_cannot_start() {
        let attempts = OAuthAttempt::default();
        let id = attempts.begin();
        assert!(attempts.finish(&id));
        assert!(attempts.claim(&id).is_none());
    }
}
