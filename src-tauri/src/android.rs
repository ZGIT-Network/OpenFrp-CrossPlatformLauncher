use serde::Deserialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::{
    ipc::Channel,
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Manager, Runtime,
};

struct AndroidLauncher<R: Runtime>(PluginHandle<R>);

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("android-launcher")
        .setup(|app, api| {
            let handle = api.register_android_plugin("com.of_cpl.app", "AndroidLauncherPlugin")?;
            app.manage(AndroidLauncher(handle));
            Ok(())
        })
        .build()
}

pub fn call<R: Runtime, T: serde::de::DeserializeOwned>(
    app: &AppHandle<R>,
    command: &str,
    arguments: Value,
) -> Result<T, String> {
    app.state::<AndroidLauncher<R>>()
        .0
        .run_mobile_plugin(command, arguments)
        .map_err(|error| error.to_string())
}

pub fn frpc_path<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    #[derive(Deserialize)]
    struct Executable {
        path: PathBuf,
    }
    Ok(call::<_, Executable>(app, "executable", json!({}))?.path)
}

pub fn start_service<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let handle = app.clone();
    #[derive(Deserialize)]
    struct ServiceStopped {
        requested: bool,
    }
    let stopped = Channel::<ServiceStopped>::new(move |event| {
        let reason = if event.deserialize::<ServiceStopped>()?.requested {
            crate::StopReason::User
        } else {
            crate::StopReason::ServiceLost
        };
        let handle = handle.clone();
        tauri::async_runtime::spawn_blocking(move || {
            if let Err(error) = crate::terminate_managed_tunnels(&handle, reason) {
                eprintln!("停止安卓隧道失败: {error}");
            }
        });
        Ok(())
    });
    call(
        app,
        "foreground",
        json!({ "active": true, "stopped": stopped }),
    )
}

pub fn stop_idle_service<R: Runtime>(app: &AppHandle<R>, idle: bool) {
    if idle {
        if let Err(error) = call::<_, ()>(app, "foreground", json!({ "active": false })) {
            eprintln!("停止安卓后台服务失败: {error}");
        }
    }
}

#[tauri::command]
pub async fn open_android_battery_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    call(&app, "batterySettings", json!({}))
}

#[tauri::command]
pub async fn open_android_notification_settings<R: Runtime>(
    app: AppHandle<R>,
) -> Result<(), String> {
    call(&app, "notificationSettings", json!({}))
}

#[tauri::command]
pub async fn check_auto_start<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
    call(&app, "bootEnabled", json!({}))
}

#[tauri::command]
pub async fn toggle_auto_start<R: Runtime>(app: AppHandle<R>, enable: bool) -> Result<(), String> {
    call(&app, "configureBoot", json!({ "enable": enable }))
}

#[tauri::command]
pub async fn take_autostart_restore<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
    call(&app, "takeBootRestore", json!({}))
}
