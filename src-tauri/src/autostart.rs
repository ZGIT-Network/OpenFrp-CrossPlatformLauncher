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
        // GIO checks the executable before it expands %% to %. Keep a literal
        // percent in an argument so both the existence check and launch work.
        if path.contains('%') {
            // The shell command is fixed. The path is passed as $1, never as code.
            format!(r#"/bin/sh -c "exec \\"\\$@\\"" sh "{escaped}""#)
        } else {
            format!("\"{escaped}\"")
        }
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
        use std::os::unix::fs::PermissionsExt;
        let desktop = home.join(".config/autostart/test-cpl.desktop");
        for name in ["Open Frp.AppImage", "Open Frp=100% $test.AppImage"] {
            let app = home.join(name);
            let observed = home.join("observed");
            std::fs::write(
                &app,
                "#!/bin/sh\nprintf '%s\\n' \"$0\" \"$@\" > \"$HOME/observed\"\n",
            )
            .unwrap();
            std::fs::set_permissions(&app, std::fs::Permissions::from_mode(0o700)).unwrap();
            let manager = build("test-cpl", &app).unwrap();
            assert!(!manager.is_enabled().unwrap());
            manager.enable().unwrap();
            assert!(manager.is_enabled().unwrap());
            let text = std::fs::read_to_string(&desktop).unwrap();
            assert!(text
                .lines()
                .any(|line| line.starts_with("Exec=") && line.ends_with(" --autostart")));

            // GIO is available on GNOME and in the Linux build environment.
            match std::process::Command::new("gio")
                .arg("launch")
                .arg(&desktop)
                .status()
            {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => eprintln!("gio unavailable"),
                status => {
                    assert!(status.unwrap().success());
                    let expected = format!("{}\n--autostart\n", app.display());
                    for _ in 0..100 {
                        if std::fs::read_to_string(&observed).ok().as_ref() == Some(&expected) {
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(20));
                    }
                    assert_eq!(std::fs::read_to_string(&observed).unwrap(), expected);
                    std::fs::remove_file(&observed).unwrap();
                }
            }
            manager.disable().unwrap();
            assert!(!manager.is_enabled().unwrap());
        }
    }
}
