//! The one window, with what a browser would otherwise take care of.

use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::webview::{DownloadEvent, NewWindowResponse, PermissionKind, PermissionResponse};
use tauri::{App, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const LABEL: &str = "main";

pub fn open(app: &App) -> tauri::Result<()> {
    let for_links = app.handle().clone();
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::default())
        .title("Bandmate")
        .inner_size(1280.0, 800.0)
        .min_inner_size(640.0, 480.0)
        .maximized(true) // the first time; after that, the way it was left
        // The scheduler must keep going while Logic covers the window (macOS 14 and later).
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        // Only our own page runs here. The system still asks, once, before the app gets either.
        .on_permission_request(|_, kind| match kind {
            PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        // "Save to file": there is no browser to pick a place, so it goes to Downloads.
        .on_download(|webview, event| {
            if let DownloadEvent::Requested { destination, .. } = event
                && let (Ok(folder), Some(name)) = (webview.path().download_dir(), destination.file_name())
            {
                *destination = folder.join(name);
            }
            true
        })
        // Links open in the real browser.
        .on_new_window(move |url, _| {
            if url.scheme() == "https" {
                let _ = for_links.opener().open_url(url, None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

pub fn focus(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
