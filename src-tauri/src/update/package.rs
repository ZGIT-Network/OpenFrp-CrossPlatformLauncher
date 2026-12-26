#[cfg(any(target_os = "linux", windows, test))]
use std::path::Path;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(dead_code)] // Each desktop build only detects its own formats.
pub(super) enum Package {
    AppImage,
    Deb,
    Rpm,
    Msi,
    Nsis,
    Portable,
    Mac,
    Unknown,
}

impl Package {
    // Tauri 2.9 only selects os-arch by default. Use the format-specific
    // keys already present in the release manifest for managed installs.
    pub(super) fn target(self, base: &str) -> Option<String> {
        let suffix = match self {
            Self::Deb => "deb",
            Self::AppImage => "appimage",
            Self::Msi => "msi",
            Self::Nsis => "nsis",
            _ => return None,
        };
        Some(format!("{base}-{suffix}"))
    }

    pub(super) fn can_install(self, path: &str) -> bool {
        match self {
            Self::Deb => path.ends_with(".deb"),
            Self::AppImage => path.ends_with(".AppImage"),
            Self::Msi => path.ends_with(".msi"),
            Self::Nsis => path.ends_with("-setup.exe"),
            Self::Mac => path.ends_with(".app.tar.gz"),
            Self::Portable | Self::Rpm | Self::Unknown => false,
        }
    }

    pub(super) fn manual(self) -> bool {
        matches!(self, Self::Portable | Self::Rpm | Self::Unknown)
    }
}

#[cfg(any(target_os = "linux", test))]
fn linux_package(
    exe: &Path,
    image: Option<&Path>,
    appdir: Option<&Path>,
    query: impl Fn(&str, &[&str]) -> Option<Vec<u8>>,
) -> Package {
    if let Some(image) = image {
        // APPIMAGE can also be inherited from a different application.
        return if image.is_file()
            && appdir.is_some_and(|dir| dir.is_absolute() && exe.starts_with(dir))
        {
            Package::AppImage
        } else {
            Package::Unknown
        };
    }
    if !exe.starts_with("/usr") {
        return Package::Unknown;
    }
    if query("dpkg", &["-S"])
        .is_some_and(|owner| owner.starts_with(b"open-frp-cross-platform-launcher:"))
    {
        return Package::Deb;
    }
    if query("rpm", &["-qf", "--qf", "%{NAME}"])
        .is_some_and(|owner| owner == b"open-frp-cross-platform-launcher")
    {
        return Package::Rpm;
    }
    Package::Unknown
}

#[cfg(target_os = "linux")]
pub(super) fn detect(app: &tauri::AppHandle) -> Package {
    use tauri::Manager;
    let Ok(exe) = std::env::current_exe() else {
        return Package::Unknown;
    };
    let env = app.env();
    linux_package(
        &exe,
        env.appimage.as_deref().map(Path::new),
        env.appdir.as_deref().map(Path::new),
        |cmd, args| {
            // Match tauri-plugin-updater's is_deb_package preconditions.
            if cmd == "dpkg"
                && !(Path::new("/var/lib/dpkg").exists() && Path::new("/etc/apt").exists())
            {
                return None;
            }
            let out = std::process::Command::new(cmd)
                .args(args)
                .arg(&exe)
                .output()
                .ok()?;
            out.status.success().then_some(out.stdout)
        },
    )
}

#[cfg(any(windows, test))]
fn installed_here(exe: &Path, directory: &str) -> bool {
    let path = Path::new(directory.trim_matches('"'));
    path.is_absolute()
        && path
            .join("openfrp_cpl.exe")
            .canonicalize()
            .is_ok_and(|candidate| candidate == exe)
}

#[cfg(any(windows, test))]
fn windows_package(msi: bool, nsis: bool) -> Package {
    match (msi, nsis) {
        (true, false) => Package::Msi,
        (false, true) => Package::Nsis,
        (false, false) => Package::Portable,
        (true, true) => Package::Unknown,
    }
}

#[cfg(windows)]
pub(super) fn detect(_: &tauri::AppHandle) -> Package {
    use winreg::{enums::*, RegKey};
    let Ok(exe) = std::env::current_exe().and_then(std::fs::canonicalize) else {
        return Package::Unknown;
    };
    // These keys are written by Tauri's WiX and NSIS templates. A portable
    // copy may coexist with an installation, so compare the actual executable.
    let matches = |root, key: &str, value: &str| {
        [KEY_WOW64_64KEY, KEY_WOW64_32KEY].into_iter().any(|view| {
            RegKey::predef(root)
                .open_subkey_with_flags(key, KEY_READ | view)
                .and_then(|k| k.get_value::<String, _>(value))
                .is_ok_and(|dir| installed_here(&exe, &dir))
        })
    };
    let msi = matches(
        HKEY_CURRENT_USER,
        r"Software\of-cpl\OpenFrp-CrossPlatformLauncher",
        "InstallDir",
    );
    let nsis = [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE].into_iter().any(|root| {
        matches(root, r"Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenFrp-CrossPlatformLauncher", "InstallLocation")
    });
    windows_package(msi, nsis)
}

#[cfg(target_os = "macos")]
pub(super) fn detect(_: &tauri::AppHandle) -> Package {
    Package::Mac
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linux_updates_follow_the_package_manager() {
        let exe = Path::new("/usr/bin/openfrp_cpl");
        let deb = |cmd: &str, _: &[&str]| {
            (cmd == "dpkg")
                .then(|| b"open-frp-cross-platform-launcher: /usr/bin/openfrp_cpl".to_vec())
        };
        assert_eq!(linux_package(exe, None, None, deb), Package::Deb);
        assert_eq!(
            linux_package(exe, None, None, |cmd, _| (cmd == "rpm")
                .then(|| b"open-frp-cross-platform-launcher".to_vec())),
            Package::Rpm
        );
        assert_eq!(
            linux_package(exe, None, None, |_, _| Some(b"other".to_vec())),
            Package::Unknown
        );
        let image = tempfile::NamedTempFile::new().unwrap();
        let dir = Some(Path::new("/tmp/.mount_cpl"));
        assert_eq!(
            linux_package(
                Path::new("/tmp/.mount_cpl/usr/bin/openfrp_cpl"),
                Some(image.path()),
                dir,
                deb
            ),
            Package::AppImage
        );
        assert_eq!(
            linux_package(exe, Some(image.path()), dir, deb),
            Package::Unknown
        );
    }

    #[test]
    fn windows_requires_a_single_matching_installer() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("openfrp_cpl.exe");
        std::fs::write(&exe, []).unwrap();
        let exe = exe.canonicalize().unwrap();
        assert!(installed_here(
            &exe,
            &format!(r#""{}""#, dir.path().display())
        ));
        assert!(!installed_here(
            &dir.path().join("portable.exe"),
            dir.path().to_str().unwrap()
        ));
        assert_eq!(windows_package(true, false), Package::Msi);
        assert_eq!(windows_package(false, true), Package::Nsis);
        assert_eq!(windows_package(false, false), Package::Portable);
        assert_eq!(windows_package(true, true), Package::Unknown);
    }

    #[test]
    fn only_the_matching_format_can_be_installed() {
        for (package, base, key, filename) in [
            (
                Package::Deb,
                "linux-x86_64",
                "linux-x86_64-deb",
                "linux-x64.deb",
            ),
            (
                Package::AppImage,
                "linux-x86_64",
                "linux-x86_64-appimage",
                "linux-x64.AppImage",
            ),
            (
                Package::Msi,
                "windows-x86_64",
                "windows-x86_64-msi",
                "windows-x64.msi",
            ),
            (
                Package::Nsis,
                "windows-aarch64",
                "windows-aarch64-nsis",
                "windows-arm64-setup.exe",
            ),
        ] {
            assert_eq!(package.target(base).as_deref(), Some(key));
            assert!(package.can_install(filename));
            assert!(!package.manual());
        }
        assert!(!Package::Deb.can_install("linux-x64.AppImage"));
        assert!(!Package::Nsis.can_install("windows-x64.msi"));
        assert!(Package::Mac.can_install("macos-universal.app.tar.gz"));
        for kind in [Package::Rpm, Package::Portable, Package::Unknown] {
            assert!(kind.manual());
            assert!(!kind.can_install("windows-x64.msi"));
            assert!(!kind.can_install("linux-x64.AppImage"));
        }
    }
}
