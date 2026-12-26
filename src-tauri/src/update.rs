mod package;

use package::Package;
use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Serialize)]
pub struct UpdateInfo {
    title: String,
    latest: String,
    msg: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    manual: Option<ManualDownload>,
}

#[derive(Serialize)]
struct ManualDownload {
    label: &'static str,
    url: String,
}

fn manual_download(
    package: Package,
    arch: &str,
    version: &str,
    mirror_url: &tauri::Url,
) -> ManualDownload {
    // Only offer a browser download. Portable and RPM files are not updater payloads.
    let file = match (package, arch) {
        (Package::Portable, "x86_64") => Some(("下载便携版", "windows-x64-portable.exe")),
        (Package::Portable, "aarch64") => Some(("下载便携版", "windows-arm64-portable.exe")),
        (Package::Rpm, "x86_64") => Some(("下载 RPM", "linux-x64.rpm")),
        _ => None,
    };
    if let Some((label, suffix)) = file {
        if mirror_url.scheme() == "https" && mirror_url.path().contains(&format!("/v{version}/")) {
            if let Ok(url) = mirror_url.join(&format!("OpenFrp-CPL_{version}_{suffix}")) {
                return ManualDownload {
                    label,
                    url: url.to_string(),
                };
            }
        }
    }
    ManualDownload {
        label: "前往下载页",
        url: format!(
            "https://github.com/ZGIT-Network/OpenFrp-CrossPlatformLauncher/releases/tag/v{version}"
        ),
    }
}

async fn detect_package(app: &AppHandle) -> Result<Package, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || package::detect(&app))
        .await
        .map_err(|e| e.to_string())
}

async fn available_update(app: &AppHandle, package: Package) -> Result<Option<Update>, String> {
    let bypass = crate::proxy_bypassed();
    let mut builder = app.updater_builder();
    if let Some(target) = tauri_plugin_updater::target().and_then(|base| package.target(&base)) {
        builder = builder.target(target);
    }
    let updater = builder
        .header("User-Agent", crate::api_proxy::user_agent())
        .map_err(|e| e.to_string())?
        .timeout(Duration::from_secs(15))
        .configure_client(move |client| if bypass { client.no_proxy() } else { client })
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    if let Some(update) = &update {
        if !package.manual() && !package.can_install(update.download_url.path()) {
            return Err("更新包与当前安装方式不匹配，请手动下载对应版本".into());
        }
    }
    Ok(update)
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    let package = detect_package(&app).await?;
    Ok(available_update(&app, package)
        .await?
        .map(|update| UpdateInfo {
            manual: package.manual().then(|| {
                manual_download(
                    package,
                    std::env::consts::ARCH,
                    &update.version,
                    &update.download_url,
                )
            }),
            title: "发现新版本".to_string(),
            latest: update.version,
            msg: update.body.unwrap_or_default(),
        }))
}

static INSTALLING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[tauri::command]
pub async fn download_and_install_update(
    app_handle: AppHandle,
    version: String,
) -> Result<(), String> {
    let _guard = INSTALLING
        .try_lock()
        .map_err(|_| "正在安装更新".to_string())?;
    let package = detect_package(&app_handle).await?;
    if package.manual() {
        return Err("当前安装方式需要手动下载更新".into());
    }
    let mut update = available_update(&app_handle, package)
        .await?
        .ok_or("没有可用的更新")?;
    if update.version != version {
        return Err("可用版本已变化，请重新检查更新".into());
    }

    update.timeout = Some(Duration::from_secs(300));
    let mut downloaded = 0u64;
    let bytes = update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                if let Some(total) = total.filter(|total| *total > 0) {
                    let percent = (100.0 * downloaded as f64 / total as f64).min(100.0);
                    let _ = app_handle.emit("update-progress", percent);
                }
            },
            || {},
        )
        .await
        .map_err(|e| format!("下载或验证更新失败: {e}"))?;
    update
        .install(bytes)
        .map_err(|e| format!("安装更新失败: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manual_download_uses_the_matching_release_and_architecture() {
        let url = "https://mirror.example/ofcpl/v0.10.2/test.msi"
            .parse()
            .unwrap();
        for (kind, arch, suffix) in [
            (Package::Portable, "x86_64", "windows-x64-portable.exe"),
            (Package::Portable, "aarch64", "windows-arm64-portable.exe"),
            (Package::Rpm, "x86_64", "linux-x64.rpm"),
        ] {
            assert_eq!(
                manual_download(kind, arch, "0.10.2", &url).url,
                format!("https://mirror.example/ofcpl/v0.10.2/OpenFrp-CPL_0.10.2_{suffix}")
            );
        }
        assert_eq!(
            manual_download(Package::Unknown, "x86_64", "0.10.2", &url).label,
            "前往下载页"
        );
        assert_eq!(
            manual_download(Package::Portable, "x86_64", "0.10.3", &url).label,
            "前往下载页"
        );
    }
}
