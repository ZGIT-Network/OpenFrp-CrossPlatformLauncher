use auto_launch::{AutoLaunch, AutoLaunchBuilder};
use std::path::Path;
#[cfg(target_os = "linux")]
use tauri::Manager;

pub const ARGUMENT: &str = "--autostart";

pub fn manager(app: &tauri::AppHandle) -> Result<AutoLaunch, String> {
    let path = std::env::current_exe().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    let path = app
        .env()
        .appimage
        .map(std::path::PathBuf::from)
        .unwrap_or(path);
    #[cfg(target_os = "macos")]
    let path = path.canonicalize().map_err(|e| e.to_string())?;
    build(&app.package_info().name, &path)
}

fn build(name: &str, path: &Path) -> Result<AutoLaunch, String> {
    if !path.is_absolute() {
        return Err("自启动需要绝对路径".into());
    }
    let path = path.to_str().ok_or("自启动路径不是有效的 UTF-8")?;
    if path.chars().any(char::is_control) {
        return Err("自启动路径包含控制字符".into());
    }
    // auto-launch 0.5 writes the path verbatim to Run and Exec. LaunchAgent takes a raw path.
    #[cfg(windows)]
    let path = format!("\"{path}\"");
    #[cfg(target_os = "linux")]
    let path = {
        // XDG decodes desktop-entry escapes before parsing the quoted Exec argument.
        let escaped = path
            .replace('\\', r"\\\\")
            .replace('"', r#"\\""#)
            .replace('$', r"\\$")
            .replace('`', r"\\`")
            .replace('%', "%%");
        format!("\"{escaped}\"")
    };
    AutoLaunchBuilder::new()
        .set_app_name(name)
        .set_app_path(&path)
        .set_use_launch_agent(true)
        .set_args(&[ARGUMENT])
        .build()
        .map_err(|e| e.to_string())
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn linux_entry_round_trip() {
        // Isolate HOME from both the user's autostart directory and other tests.
        if std::env::var_os("OFCPL_AUTOSTART_TEST_HOME").is_none() {
            let dir = tempfile::tempdir().unwrap();
            let result = std::process::Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "autostart::tests::linux_entry_round_trip"])
                .env("HOME", dir.path())
                .env("OFCPL_AUTOSTART_TEST_HOME", dir.path())
                .status()
                .unwrap();
            assert!(result.success());
            return;
        }

        let home = std::path::PathBuf::from(std::env::var_os("OFCPL_AUTOSTART_TEST_HOME").unwrap());
        assert_eq!(std::env::var_os("HOME").unwrap(), home);
        std::fs::create_dir(home.join(".config")).unwrap();
        let manager = build("test-cpl", Path::new("/opt/Open Frp/100% CPL.AppImage")).unwrap();
        assert!(!manager.is_enabled().unwrap());
        manager.enable().unwrap();
        assert!(manager.is_enabled().unwrap());
        let text =
            std::fs::read_to_string(home.join(".config/autostart/test-cpl.desktop")).unwrap();
        assert!(text
            .lines()
            .any(|line| line == r#"Exec="/opt/Open Frp/100%% CPL.AppImage" --autostart"#));
        manager.disable().unwrap();
        assert!(!manager.is_enabled().unwrap());
    }
}
