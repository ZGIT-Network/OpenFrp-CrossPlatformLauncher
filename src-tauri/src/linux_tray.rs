// libappindicator-sys panics instead of returning an error when no provider is
// installed. Keep the library loaded until the tray has acquired its own handle.
pub(super) fn load_indicator() -> Option<libloading::Library> {
    [
        "libayatana-appindicator3.so.1",
        "libappindicator3.so.1",
        "libayatana-appindicator3.so",
        "libappindicator3.so",
    ]
    .iter()
    .find_map(|name| {
        // SAFETY: same fixed system libraries as libappindicator-sys, on GTK's main thread.
        unsafe { libloading::Library::new(*name) }.ok()
    })
}

// A successfully created AppIndicator can still be invisible, e.g. on GNOME
// without an indicator extension. Panels can restart while CPL is running.
pub(super) async fn has_host() -> bool {
    tokio::time::timeout(std::time::Duration::from_millis(400), async {
        match notifier_host().await {
            Ok(registered) => registered,
            Err(_) => tokio::task::spawn_blocking(xembed_host)
                .await
                .unwrap_or(false),
        }
    })
    .await
    .unwrap_or(false)
}

async fn notifier_host() -> zbus::Result<bool> {
    let bus = zbus::Connection::session().await?;
    let watcher = zbus::Proxy::new(
        &bus,
        "org.kde.StatusNotifierWatcher",
        "/StatusNotifierWatcher",
        "org.kde.StatusNotifierWatcher",
    )
    .await?;
    watcher.get_property("IsStatusNotifierHostRegistered").await
}

// Traditional X11 panels own a per-screen system tray selection.
fn xembed_host() -> bool {
    let Ok(x) = x11_dl::xlib::Xlib::open() else {
        return false;
    };
    // SAFETY: the display is opened and closed on this thread. The selection
    // name is NUL-terminated and remains alive through the XInternAtom call.
    unsafe {
        let display = (x.XOpenDisplay)(std::ptr::null());
        if display.is_null() {
            return false;
        }
        let screen = (x.XDefaultScreen)(display);
        let name = format!("_NET_SYSTEM_TRAY_S{screen}\0");
        let atom = (x.XInternAtom)(display, name.as_ptr().cast(), 1);
        let owned = atom != 0 && (x.XGetSelectionOwner)(display, atom) != 0;
        (x.XCloseDisplay)(display);
        owned
    }
}
