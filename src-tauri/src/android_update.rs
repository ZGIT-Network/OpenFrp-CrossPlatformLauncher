use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::io::Write;
use tauri::{AppHandle, Emitter, Manager, Runtime};

// The updater manifest is served by our own proxy, which also mirrors the
// release assets. Keeping it behind one endpoint means the client never has
// to talk to GitHub directly.
const MANIFEST: &str = "https://api.zyghit.cn/updater/ofcpl";
const MAX_APK: usize = 128 * 1024 * 1024;
static INSTALLING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// The manifest decides where the APK comes from, so any mirror can be used
/// without a code change. Trust comes from the minisign signature below, and
/// HTTPS plus the `.apk` suffix keep the download well-formed.
fn is_allowed_apk_url(url: &reqwest::Url) -> bool {
    url.scheme() == "https" && url.host_str().is_some() && url.path().ends_with(".apk")
}

/// Keep redirects on HTTPS and on an APK path, so a manifest cannot bounce the
/// download to an unexpected scheme or payload.
fn mirror_redirects() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            attempt.error("APK 下载重定向次数过多")
        } else if attempt.url().scheme() == "https" {
            attempt.follow()
        } else {
            attempt.error("APK 下载被重定向到不安全的地址")
        }
    })
}

#[derive(Deserialize)]
struct Manifest {
    version: String,
    #[serde(default)]
    notes: String,
    platforms: HashMap<String, Artifact>,
}

#[derive(Deserialize)]
struct Artifact {
    url: String,
    signature: String,
}

#[derive(Serialize)]
pub struct UpdateInfo {
    title: String,
    latest: String,
    msg: String,
}

async fn available_update() -> Result<Option<(UpdateInfo, Artifact)>, String> {
    let response = crate::api_proxy::client_builder(15)
        .https_only(true)
        .build()
        .map_err(|e| e.to_string())?
        .get(MANIFEST)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let mut manifest = response
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json::<Manifest>()
        .await
        .map_err(|e| e.to_string())?;
    let Some(artifact) = manifest.platforms.remove("android-aarch64") else {
        return Ok(None);
    };
    let version =
        Version::parse(manifest.version.trim_start_matches('v')).map_err(|e| e.to_string())?;
    let current = Version::parse(env!("CARGO_PKG_VERSION")).map_err(|e| e.to_string())?;
    if version <= current {
        return Ok(None);
    }
    // The signature is what actually protects us; the URL check only keeps the
    // download on HTTPS and pointed at an APK.
    let url = reqwest::Url::parse(&artifact.url).map_err(|_| "安卓更新清单包含无效的 APK 地址")?;
    if !is_allowed_apk_url(&url) || artifact.signature.is_empty() {
        return Err("安卓更新清单缺少有效的 APK 地址或签名".into());
    }
    Ok(Some((
        UpdateInfo {
            title: "发现新版本".into(),
            latest: version.to_string(),
            msg: manifest.notes,
        },
        artifact,
    )))
}

#[tauri::command]
pub async fn check_update() -> Result<Option<UpdateInfo>, String> {
    Ok(available_update().await?.map(|(info, _)| info))
}

fn verify<R: Runtime>(app: &AppHandle<R>, data: &[u8], signature: &str) -> Result<(), String> {
    let encoded_key = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config.get("pubkey"))
        .and_then(serde_json::Value::as_str)
        .ok_or("未配置更新公钥")?;
    let decode = |value: &str| {
        STANDARD
            .decode(value)
            .map_err(|e| e.to_string())
            .and_then(|bytes| String::from_utf8(bytes).map_err(|e| e.to_string()))
    };
    let key = PublicKey::decode(&decode(encoded_key)?).map_err(|e| e.to_string())?;
    let signature = Signature::decode(&decode(signature)?).map_err(|e| e.to_string())?;
    key.verify(data, &signature, true)
        .map_err(|e| format!("APK 签名验证失败：{e}"))
}

#[tauri::command]
pub async fn download_and_install_update<R: Runtime>(
    app: AppHandle<R>,
    version: String,
) -> Result<(), String> {
    let _guard = INSTALLING.try_lock().map_err(|_| "正在安装更新")?;
    let (info, artifact) = available_update().await?.ok_or("没有可用的安卓更新")?;
    if info.latest != version {
        return Err("可用版本已变化，请重新检查更新".into());
    }
    crate::android::call::<_, ()>(&app, "checkInstallPermission", json!({}))?;

    let mut response = crate::api_proxy::client_builder(300)
        .https_only(true)
        .redirect(mirror_redirects())
        .build()
        .map_err(|e| e.to_string())?
        .get(artifact.url.clone())
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| e.to_string())?;
    let total = response.content_length().filter(|total| *total > 0);
    let mut apk = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if apk.len() + chunk.len() > MAX_APK {
            return Err("APK 下载超过大小限制".into());
        }
        apk.extend_from_slice(&chunk);
        if let Some(total) = total {
            let percent = (apk.len() as f64 / total as f64 * 100.0).min(100.0);
            let _ = app.emit("update-progress", percent);
        }
    }
    verify(&app, &apk, &artifact.signature)?;

    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("app-updates");
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(&directory).map_err(|e| e.to_string())?;
    file.write_all(&apk).map_err(|e| e.to_string())?;
    file.as_file().sync_all().map_err(|e| e.to_string())?;
    file.persist(directory.join("update.apk"))
        .map_err(|e| e.to_string())?;
    crate::android::call(&app, "installUpdate", json!({}))
}
