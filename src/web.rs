//! A shared WebView2 environment serves embedded assets and exchanges JSON messages with the
//! native host.
use crate::{app, util::{fnv, take_pwstr}};
use serde_json::Value;
use std::{cell::RefCell, sync::mpsc};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Win32::{Foundation::*, System::Com::IStream, UI::Shell::SHCreateMemStream},
    core::{Error, HSTRING, Interface, PCWSTR, PWSTR, Result, w},
};

pub const ORIGIN: &str = "https://moonie.localhost/";
static ASSETS: &[(&str, &str, &[u8])] = include!(concat!(env!("OUT_DIR"), "/assets.rs"));

/// Request one renderer and an in-process network service; the UI reads embedded resources.
/// Disable background browser services, including updates, autofill server communication and
/// reputation checks.
/// Disable delegated compositing to avoid driver flicker and Graphite to reduce shader delays
/// when opening cards.
const ARGUMENTS: &str = concat!(
    "--disable-features=msSmartScreenProtection,msWebOOUI,msPdfOOUI,OptimizationHints,Translate,",
    "AutofillServerCommunication,MediaRouter,InterestFeedContentSuggestions,SpareRendererForSitePerProcess,",
    "BackForwardCache,CalculateNativeWinOcclusion,DelegatedCompositing,SkiaGraphite",
    " --enable-features=NetworkServiceInProcess2",
    " --renderer-process-limit=1 --disable-background-networking --disable-component-update",
    " --disable-domain-reliability --disable-sync --no-pings --no-first-run --disable-extensions",
    " --disk-cache-size=1048576 --autoplay-policy=user-gesture-required"
);

thread_local! {
    static ENVIRONMENT: RefCell<Option<ICoreWebView2Environment>> = const { RefCell::new(None) };
    /// Content-addressed images let the page reuse a cover or icon until its bytes change.
    static PICTURES: RefCell<Vec<(String, String, Vec<u8>)>> = const { RefCell::new(Vec::new()) };
}

pub fn environment() -> Result<ICoreWebView2Environment> {
    if let Some(env) = ENVIRONMENT.with_borrow(|e| e.clone()) {
        return Ok(env);
    }
    let options = CoreWebView2EnvironmentOptions::default();
    #[cfg_attr(not(debug_assertions), allow(unused_mut))]
    let mut arguments = ARGUMENTS.to_owned();
    #[cfg(debug_assertions)]
    if let Ok(more) = std::env::var("MOONIE_BROWSER_ARGS") {
        if let Some(only) = more.strip_prefix("=") {
            arguments = only.to_owned();
        } else {
            arguments = format!("{arguments} {more}");
        }
    }
    unsafe {
        options.set_additional_browser_arguments(arguments);
        options.set_language(crate::words::language().to_owned());
        options.set_are_browser_extensions_enabled(false);
    }
    let folder = HSTRING::from(crate::store::folder().join("webview").as_os_str());
    let (tx, rx) = mpsc::channel();
    let shared: ICoreWebView2EnvironmentOptions = options.into();
    CreateCoreWebView2EnvironmentCompletedHandler::wait_for_async_operation(
        Box::new(move |handler| unsafe {
            CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &folder, &shared, &handler)
                .map_err(webview2_com::Error::WindowsError)
        }),
        Box::new(move |code, env| {
            code?;
            let _ = tx.send(env);
            Ok(())
        }),
    )
    .map_err(plain)?;
    let env = rx.recv().ok().flatten().ok_or_else(|| Error::from(E_FAIL))?;
    ENVIRONMENT.set(Some(env.clone()));
    Ok(env)
}
pub fn plain(error: webview2_com::Error) -> Error {
    match error {
        webview2_com::Error::WindowsError(e) => e,
        _ => E_FAIL.into(),
    }
}

/// Return a local URL for the image. Keep up to 24 recently registered covers and icons.
pub fn picture(mime: &str, bytes: Vec<u8>) -> String {
    let name = format!("picture/{:016x}", fnv(&bytes));
    PICTURES.with_borrow_mut(|all| {
        if let Some(i) = all.iter().position(|(n, ..)| *n == name) {
            all[i..].rotate_left(1);
        } else {
            if all.len() >= 24 {
                all.remove(0);
            }
            all.push((name.clone(), mime.to_owned(), bytes));
        }
    });
    format!("{ORIGIN}{name}")
}

fn respond(
    env: &ICoreWebView2Environment,
    args: &ICoreWebView2WebResourceRequestedEventArgs,
) -> Result<()> {
    unsafe {
        let mut raw = PWSTR::null();
        args.Request()?.Uri(&mut raw)?;
        let uri = take_pwstr(raw);
        let name = uri.strip_prefix(ORIGIN).unwrap_or("").split(['?', '#']).next().unwrap_or("");
        let found = ASSETS.iter().find(|(n, ..)| *n == name).map(|(_, mime, bytes)| ((*mime).to_owned(), bytes.to_vec()));
        let found = found.or_else(|| PICTURES.with_borrow(|all| all.iter().find(|(n, ..)| n == name).map(|(_, mime, bytes)| (mime.clone(), bytes.clone()))));
        let (status, mime, stream): (i32, String, Option<IStream>) = match found {
            Some((mime, bytes)) => (200, mime, SHCreateMemStream(Some(&bytes))),
            None => (404, "text/plain".into(), None),
        };
        let headers = HSTRING::from(format!(
            "Content-Type: {mime}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff"
        ));
        let response = env.CreateWebResourceResponse(stream.as_ref(), status, w!("OK"), &headers)?;
        args.SetResponse(&response)
    }
}

/// Apply the embedded page's navigation and permission rules, then register its event handlers.
pub fn prepare(view: &ICoreWebView2, page: &str) -> Result<()> {
    unsafe {
        let settings = view.Settings()?;
        settings.SetAreDefaultContextMenusEnabled(false)?;
        settings.SetIsStatusBarEnabled(false)?;
        settings.SetIsZoomControlEnabled(false)?;
        settings.SetAreDevToolsEnabled(cfg!(debug_assertions))?;
        settings.SetAreHostObjectsAllowed(false)?;
        settings.SetIsBuiltInErrorPageEnabled(false)?;
        if let Ok(s) = settings.cast::<ICoreWebView2Settings3>() {
            s.SetAreBrowserAcceleratorKeysEnabled(false)?;
        }
        if let Ok(s) = settings.cast::<ICoreWebView2Settings4>() {
            s.SetIsGeneralAutofillEnabled(false)?;
            s.SetIsPasswordAutosaveEnabled(false)?;
        }
        if let Ok(s) = settings.cast::<ICoreWebView2Settings5>() {
            s.SetIsPinchZoomEnabled(false)?;
        }
        if let Ok(s) = settings.cast::<ICoreWebView2Settings6>() {
            s.SetIsSwipeNavigationEnabled(false)?;
        }
        if let Ok(s) = settings.cast::<ICoreWebView2Settings8>() {
            s.SetIsReputationCheckingRequired(false)?;
        }
        let env = environment()?;
        let mut token = 0;
        view.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
        view.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                args.map_or(Ok(()), |args| respond(&env, &args))
            })),
            &mut token,
        )?;
        view.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut raw = PWSTR::null();
                args.Uri(&mut raw)?;
                args.SetCancel(!take_pwstr(raw).starts_with(ORIGIN))
            })),
            &mut token,
        )?;
        view.add_NewWindowRequested(
            &NewWindowRequestedEventHandler::create(Box::new(move |_, args| {
                args.map_or(Ok(()), |args| args.SetHandled(true))
            })),
            &mut token,
        )?;
        view.add_PermissionRequested(
            &PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                args.map_or(Ok(()), |args| args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY))
            })),
            &mut token,
        )?;
        view.add_WebMessageReceived(
            &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut raw = PWSTR::null();
                args.WebMessageAsJson(&mut raw)?;
                if let Ok(message) = serde_json::from_str::<Value>(&take_pwstr(raw)) {
                    app::post(app::Event::Page(message));
                }
                Ok(())
            })),
            &mut token,
        )?;
        view.add_ProcessFailed(
            &ProcessFailedEventHandler::create(Box::new(move |_, args| {
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
                if let Some(args) = args {
                    args.ProcessFailedKind(&mut kind)?;
                }
                app::post(app::Event::PageFailed(kind.0));
                Ok(())
            })),
            &mut token,
        )?;
        view.Navigate(&HSTRING::from(format!("{ORIGIN}{page}")))
    }
}

pub fn send(view: &ICoreWebView2, message: &Value) {
    let _ = unsafe { view.PostWebMessageAsJson(&HSTRING::from(message.to_string())) };
}
