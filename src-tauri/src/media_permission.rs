//! WebView2 microphone permission (P5.17-05).
//!
//! Production Tauri runs in WebView2, which denies `getUserMedia` unless the
//! host answers the permission request. Record & Compare only calls
//! `getUserMedia` after the user explicitly enables recording, so auto-allowing
//! the microphone permission here matches the user's intent while the OS still
//! governs the underlying device access. Only the app's own pages are allowed;
//! a request from any other origin is denied (review #6).
//!
//! Written defensively: every failure is ignored, so the worst case is that no
//! handler is installed and the web layer falls back to its permission-denied
//! state (Bass Practice stays fully usable). It never panics on the webview path.
//!
//! Runtime behaviour is verified on the target Windows machine during hardware
//! acceptance; this module only needs to compile cleanly here.

#[cfg(windows)]
pub fn install(webview: tauri::webview::PlatformWebview) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2, ICoreWebView2PermissionRequestedEventArgs, COREWEBVIEW2_PERMISSION_KIND,
        COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        COREWEBVIEW2_PERMISSION_STATE_DENY,
    };
    use webview2_com::{take_pwstr, PermissionRequestedEventHandler};

    let core: ICoreWebView2 = match unsafe { webview.controller().CoreWebView2() } {
        Ok(core) => core,
        Err(_) => return,
    };

    // The handler type comes from webview2-com, which pins its own windows-core; leaving the
    // closure's result type to that type keeps the two crates' error types apart.
    let handler = PermissionRequestedEventHandler::create(Box::new(
        |_sender: Option<ICoreWebView2>,
         args: Option<ICoreWebView2PermissionRequestedEventArgs>| {
            if let Some(args) = args {
                let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                if unsafe { args.PermissionKind(&mut kind) }.is_ok()
                    && kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE
                {
                    let mut uri = Default::default();
                    let from_app = unsafe { args.Uri(&mut uri) }.is_ok()
                        && allows_microphone_from(&take_pwstr(uri));
                    let state = if from_app {
                        COREWEBVIEW2_PERMISSION_STATE_ALLOW
                    } else {
                        COREWEBVIEW2_PERMISSION_STATE_DENY
                    };
                    let _ = unsafe { args.SetState(state) };
                }
            }
            Ok(())
        },
    ));

    let mut token = Default::default();
    let _ = unsafe { core.add_PermissionRequested(&handler, &mut token) };
}

#[cfg(not(windows))]
pub fn install(_webview: tauri::webview::PlatformWebview) {
    // Non-Windows webviews (WKWebView/WebKitGTK) prompt or grant natively; the
    // web layer handles the outcome.
}

/// review #6: the app's own origins. `IsUserInitiated` is not checked: some recordings start after an await,
/// not right after the press.
const APP_ORIGINS: &[&str] = &["http://tauri.localhost", "tauri://localhost"];
const DEV_ORIGINS: &[&str] = &["http://localhost:1420"];

/// Whether a microphone request from `uri` may be allowed: only from the app itself (the dev server in debug builds).
fn allows_microphone_from(uri: &str) -> bool {
    let dev: &[&str] = if cfg!(debug_assertions) {
        DEV_ORIGINS
    } else {
        &[]
    };
    APP_ORIGINS.iter().chain(dev).any(|origin| {
        uri.strip_prefix(origin)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#']))
    })
}

#[cfg(test)]
mod tests {
    use super::allows_microphone_from;

    #[test]
    fn review_6_allows_only_the_app_itself() {
        for uri in [
            "http://tauri.localhost/",
            "http://tauri.localhost/index.html?x=1#bass",
            "http://tauri.localhost",
            "tauri://localhost/",
        ] {
            assert!(allows_microphone_from(uri), "{uri}");
        }
        assert_eq!(
            allows_microphone_from("http://localhost:1420/"),
            cfg!(debug_assertions)
        );
        for uri in [
            "",
            "https://example.com/",
            "http://tauri.localhost.example.com/",
            "http://tauri.localhost@example.com/",
            "http://tauri.localhost:8080/",
            "https://tauri.localhost/",
            "http://localhost:14200/",
            "http://localhost/",
            "file:///C:/x.html",
            "about:blank",
        ] {
            assert!(!allows_microphone_from(uri), "{uri}");
        }
    }
}
