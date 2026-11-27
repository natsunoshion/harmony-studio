#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            // WKWebView requires a download handler for portable project exports.
            tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
                .on_download(|_, event| match event {
                    tauri::webview::DownloadEvent::Requested { url, .. } => url.scheme() == "blob"
                        || (url.scheme() == "http" && url.host_str() == Some("127.0.0.1")
                            && matches!(url.port(), Some(8765 | 8766))),
                    _ => true,
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run Harmony Studio");
}
