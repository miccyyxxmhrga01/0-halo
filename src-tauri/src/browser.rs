use serde::Deserialize;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::webview::WebviewBuilder;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl};
use url::Url;

const BROWSER_LABEL: &str = "halo-browser";
const DEFAULT_BROWSER_URL: &str = "https://chatgpt.com";

#[derive(Default, Clone)]
pub struct BrowserState {
    pub last_url: Arc<Mutex<Option<String>>>,
    pub op_lock: Arc<tokio::sync::Mutex<()>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserSyncRequest {
    pub url: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub visible: bool,
}

fn is_port_suffix(rest: &str) -> bool {
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let port_part = &rest[..end];
    !port_part.is_empty() && port_part.bytes().all(|b| b.is_ascii_digit())
}

fn has_valid_scheme_prefix(s: &str) -> bool {
    let mut chars = s.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphabetic() => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}

pub fn normalize_browser_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Url::parse(DEFAULT_BROWSER_URL)
            .map_err(|err| format!("Invalid default URL: {err}"));
    }

    if trimmed.contains("://") {
        let parsed = Url::parse(trimmed).map_err(|err| format!("Invalid URL '{trimmed}': {err}"))?;
        return match parsed.scheme() {
            "http" | "https" => Ok(parsed),
            other => Err(format!("Unsupported URL scheme '{other}:'. Only http and https are allowed.")),
        };
    }

    let lower = trimmed.to_ascii_lowercase();
    let is_localhost = lower == "localhost"
        || lower.starts_with("localhost:")
        || lower.starts_with("localhost/")
        || lower.starts_with("localhost?")
        || lower == "127.0.0.1"
        || lower.starts_with("127.0.0.1:")
        || lower.starts_with("127.0.0.1/")
        || lower.starts_with("127.0.0.1?");
    if is_localhost {
        return Url::parse(&format!("http://{trimmed}"))
            .map_err(|err| format!("Invalid localhost URL '{trimmed}': {err}"));
    }

    // Reject explicit non-http(s) schemes like javascript:, file:, data:, mailto:, etc.
    if let Some((before_colon, after_colon)) = trimmed.split_once(':') {
        let no_delim_before_colon = !before_colon.contains(['/', '?', '#', ' ', '\t']);
        if no_delim_before_colon && has_valid_scheme_prefix(before_colon) && !is_port_suffix(after_colon) {
            return Err(format!(
                "Unsupported URL scheme '{before_colon}:'. Only http and https are allowed."
            ));
        }
    }

    let has_whitespace = trimmed.chars().any(char::is_whitespace);
    if trimmed.contains('.') && !has_whitespace {
        return Url::parse(&format!("https://{trimmed}"))
            .map_err(|err| format!("Invalid URL '{trimmed}': {err}"));
    }

    Url::parse_with_params("https://www.google.com/search", &[("q", trimmed)])
        .map_err(|err| format!("Failed to build search URL: {err}"))
}

fn browser_profile_dir() -> Result<PathBuf, String> {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|p| p.join("0 - Halo"))
        .or_else(|| {
            std::env::var_os("USERPROFILE")
                .map(PathBuf::from)
                .map(|p| p.join(".0-halo"))
        })
        .unwrap_or_else(|| PathBuf::from("."));
    let profile_dir = base.join("browser-profile");
    fs::create_dir_all(&profile_dir)
        .map_err(|err| format!("Failed to create browser profile directory: {err}"))?;
    Ok(profile_dir)
}

fn set_last_url(state: &BrowserState, url: Option<String>) {
    if let Ok(mut guard) = state.last_url.lock() {
        *guard = url;
    }
}

fn get_last_url(state: &BrowserState) -> Option<String> {
    state.last_url.lock().ok().and_then(|g| g.clone())
}

pub fn sync_browser(
    app: &AppHandle,
    state: &BrowserState,
    req: BrowserSyncRequest,
) -> Result<String, String> {
    if !req.visible || req.width < 10.0 || req.height < 10.0 {
        if let Some(wv) = app.get_webview(BROWSER_LABEL) {
            let _ = wv.hide();
        }
        return Ok(get_last_url(state).unwrap_or_default());
    }

    if let Some(wv) = app.get_webview(BROWSER_LABEL) {
        wv.set_position(LogicalPosition::new(req.x, req.y))
            .map_err(|err| format!("Failed to position browser view: {err}"))?;
        wv.set_size(LogicalSize::new(req.width, req.height))
            .map_err(|err| format!("Failed to resize browser view: {err}"))?;

        if let Some(raw_url) = req.url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let parsed = normalize_browser_url(raw_url)?;
            let parsed_str = parsed.as_str().to_string();
            let last = get_last_url(state);
            if last.as_deref() != Some(parsed_str.as_str()) {
                wv.navigate(parsed)
                    .map_err(|err| format!("Failed to navigate browser view: {err}"))?;
                set_last_url(state, Some(parsed_str.clone()));
            }
        }

        wv.show()
            .map_err(|err| format!("Failed to show browser view: {err}"))?;

        return Ok(get_last_url(state).unwrap_or_default());
    }

    let initial_raw = req.url.as_deref().unwrap_or("");
    let parsed = normalize_browser_url(initial_raw)?;
    let parsed_str = parsed.as_str().to_string();
    let profile_dir = browser_profile_dir()?;

    let window = app
        .get_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    let app_handle = app.clone();
    let nav_state = state.clone();

    let builder = WebviewBuilder::new(BROWSER_LABEL, WebviewUrl::External(parsed))
        .data_directory(profile_dir)
        .on_navigation(move |nav_url| {
            let scheme = nav_url.scheme();
            let allowed = matches!(scheme, "http" | "https" | "about");
            if allowed {
                let url_str = nav_url.as_str().to_string();
                set_last_url(&nav_state, Some(url_str.clone()));
                let _ = app_handle.emit("halo-browser-url", url_str);
            }
            allowed
        });

    window
        .add_child(
            builder,
            LogicalPosition::new(req.x, req.y),
            LogicalSize::new(req.width, req.height),
        )
        .map_err(|err| format!("Failed to create embedded browser view: {err}"))?;

    set_last_url(state, Some(parsed_str.clone()));
    Ok(parsed_str)
}

pub fn navigate_browser(
    app: &AppHandle,
    state: &BrowserState,
    raw_url: &str,
) -> Result<String, String> {
    let parsed = normalize_browser_url(raw_url)?;
    let parsed_str = parsed.as_str().to_string();

    if let Some(wv) = app.get_webview(BROWSER_LABEL) {
        wv.navigate(parsed)
            .map_err(|err| format!("Failed to navigate browser: {err}"))?;
    }
    set_last_url(state, Some(parsed_str.clone()));
    Ok(parsed_str)
}

pub fn control_browser(
    app: &AppHandle,
    state: &BrowserState,
    action: &str,
) -> Result<(), String> {
    match action {
        "back" => {
            if let Some(wv) = app.get_webview(BROWSER_LABEL) {
                wv.eval("history.back()")
                    .map_err(|err| format!("Failed to go back: {err}"))?;
            }
            Ok(())
        }
        "forward" => {
            if let Some(wv) = app.get_webview(BROWSER_LABEL) {
                wv.eval("history.forward()")
                    .map_err(|err| format!("Failed to go forward: {err}"))?;
            }
            Ok(())
        }
        "reload" => {
            if let Some(wv) = app.get_webview(BROWSER_LABEL) {
                wv.reload()
                    .map_err(|err| format!("Failed to reload browser: {err}"))?;
            }
            Ok(())
        }
        "hide" => {
            if let Some(wv) = app.get_webview(BROWSER_LABEL) {
                wv.hide()
                    .map_err(|err| format!("Failed to hide browser: {err}"))?;
            }
            Ok(())
        }
        "close" => {
            set_last_url(state, None);
            if let Some(wv) = app.get_webview(BROWSER_LABEL) {
                wv.close()
                    .map_err(|err| format!("Failed to close browser: {err}"))?;
            }
            Ok(())
        }
        other => Err(format!("Unknown browser action '{other}'.")),
    }
}

#[allow(dead_code)]
pub fn get_browser_url(app: &AppHandle) -> Option<String> {
    app.get_webview(BROWSER_LABEL)
        .and_then(|wv| wv.url().ok().map(|u| u.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_browser_url_handles_valid_and_invalid_inputs() {
        assert_eq!(
            normalize_browser_url("https://claude.ai/new").unwrap().as_str(),
            "https://claude.ai/new"
        );
        assert_eq!(
            normalize_browser_url("http://example.com").unwrap().as_str(),
            "http://example.com/"
        );
        assert_eq!(
            normalize_browser_url("localhost:5173").unwrap().as_str(),
            "http://localhost:5173/"
        );
        assert_eq!(
            normalize_browser_url("127.0.0.1:8080/status").unwrap().as_str(),
            "http://127.0.0.1:8080/status"
        );
        assert_eq!(
            normalize_browser_url("chatgpt.com").unwrap().as_str(),
            "https://chatgpt.com/"
        );
        assert_eq!(
            normalize_browser_url("example.com:8080/app").unwrap().as_str(),
            "https://example.com:8080/app"
        );
        assert_eq!(
            normalize_browser_url("").unwrap().as_str(),
            "https://chatgpt.com/"
        );

        let search = normalize_browser_url("rust tauri child webview").unwrap();
        assert_eq!(search.scheme(), "https");
        assert_eq!(search.host_str(), Some("www.google.com"));
        assert!(search.query().unwrap_or("").contains("q=rust+tauri+child+webview"));

        assert!(normalize_browser_url("javascript:alert(1)").is_err());
        assert!(normalize_browser_url("javascript: alert(1)").is_err());
        assert!(normalize_browser_url("file:///C:/Windows/System32").is_err());
        assert!(normalize_browser_url("data:text/html,<script>alert(1)</script>").is_err());
        assert!(normalize_browser_url("ftp://example.com/file").is_err());
    }
}
