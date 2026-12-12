use crate::api_proxy::{client_builder, OPENFRP_API_BASES};
use reqwest::Client;
use reqwest_cookie_store::{CookieStore, CookieStoreMutex};
use std::io::{BufRead, BufReader, Write};
use std::sync::{Arc, Mutex};

// Only the session identifier crosses IPC. Cookies stay in the native client.
#[derive(Clone)]
pub struct WebSession {
    pub id: String,
    pub base: &'static str,
    pub jar: Arc<CookieStoreMutex>,
}

static ACTIVE: Mutex<Option<WebSession>> = Mutex::new(None);

fn path() -> std::path::PathBuf {
    crate::get_app_dir().join("natayark-session")
}

pub fn client(jar: Arc<CookieStoreMutex>) -> Result<Client, String> {
    client_builder(12)
        .https_only(true)
        .cookie_provider(jar)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())
}

impl WebSession {
    pub fn register(self) {
        *ACTIVE.lock().unwrap() = Some(self);
    }

    fn read(mut reader: impl BufRead, id: &str) -> Option<Self> {
        let mut line = String::new();
        reader.read_line(&mut line).ok()?;
        let (saved_id, origin) = line.trim_end().split_once(' ')?;
        if saved_id != id {
            return None;
        }
        let base = OPENFRP_API_BASES.into_iter().find(|base| *base == origin)?;
        let cookies = CookieStore::load_json(reader).ok()?;
        if cookies.iter_unexpired().next().is_none() {
            return None;
        }
        Some(Self {
            id: id.to_owned(),
            base,
            jar: Arc::new(CookieStoreMutex::new(cookies)),
        })
    }

    pub fn find(id: &str) -> Option<Self> {
        let mut active = ACTIVE.lock().unwrap();
        if active.is_none() {
            *active = Self::read(BufReader::new(std::fs::File::open(path()).ok()?), id);
        }
        active.as_ref().filter(|session| session.id == id).cloned()
    }

    fn write(&self, mut writer: impl Write) -> Result<(), String> {
        writeln!(writer, "{} {}", self.id, self.base).map_err(|e| e.to_string())?;
        // Respect the server's expiration and omit non-persistent cookies.
        self.jar
            .lock()
            .unwrap()
            .save_json(&mut writer)
            .map_err(|e| e.to_string())
    }

    pub fn persist(&self) -> Result<(), String> {
        let active = ACTIVE.lock().unwrap();
        if active.as_ref().is_some_and(|session| session.id == self.id) {
            let mut temp =
                tempfile::NamedTempFile::new_in(crate::get_app_dir()).map_err(|e| e.to_string())?;
            self.write(&mut temp)?;
            temp.persist(path()).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[tauri::command]
pub fn forget_web_session(session_id: String) {
    let mut active = ACTIVE.lock().unwrap();
    if active.as_ref().is_some_and(|s| s.id == session_id) {
        *active = None;
        let _ = std::fs::remove_file(path());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::cookie::CookieStore as _;
    use reqwest::{header::HeaderValue, Url};

    #[test]
    fn only_persistent_cookies_survive_and_only_on_their_origin() {
        let base = OPENFRP_API_BASES[1];
        let session = WebSession {
            id: "attempt".into(),
            base,
            jar: Arc::default(),
        };
        let callback = Url::parse(&format!("{base}/oauth2/callback")).unwrap();
        let values = [
            HeaderValue::from_static(
                "authorization=fixture; HttpOnly; Secure; Path=/; Max-Age=600",
            ),
            HeaderValue::from_static("temp=local; Secure; Path=/"),
        ];
        session.jar.set_cookies(&mut values.iter(), &callback);
        let mut saved = vec![];
        session.write(&mut saved).unwrap();
        assert!(WebSession::read(&saved[..], "other").is_none());
        let restored = WebSession::read(&saved[..], "attempt").unwrap();
        let profile = Url::parse(&format!("{base}/frp/api/getUserInfo")).unwrap();
        assert_eq!(
            restored.jar.cookies(&profile).unwrap(),
            "authorization=fixture"
        );
        assert!(restored
            .jar
            .cookies(&Url::parse(OPENFRP_API_BASES[0]).unwrap())
            .is_none());
    }
}
