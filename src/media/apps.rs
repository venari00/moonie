//! Maps Windows media sessions to apps and music services.
use super::Source;
use crate::util::{take_pwstr, wide};
use windows::{
    Win32::{
        Foundation::*,
        Storage::EnhancedStorage::{PKEY_AppUserModel_ID, PKEY_Link_TargetParsingPath},
        System::{Com::*, Threading::*},
        UI::{Shell::*, WindowsAndMessaging::*},
    },
    core::{BOOL, HSTRING, Interface, PCWSTR, PWSTR},
};

/// Known player identities and their service hosts.
const MUSIC: &[(&str, &str)] = &[
    ("spotify", "open.spotify.com"),
    ("applemusic", "music.apple.com"),
    ("itunes", "music.apple.com"),
    ("cider", "music.apple.com"),
    ("tidal", "tidal.com"),
    ("deezer", "deezer.com"),
    ("amazonmusic", "music.amazon.com"),
    ("amazon music", "music.amazon.com"),
    ("youtube-music", "music.youtube.com"),
    ("youtube music", "music.youtube.com"),
    ("youtubemusic", "music.youtube.com"),
    ("soundcloud", "soundcloud.com"),
    ("pandora", "pandora.com"),
    ("yandexmusic", "music.yandex.ru"),
    ("yandex.music", "music.yandex.ru"),
    ("yandex music", "music.yandex.ru"),
    ("qobuz", ""),
    ("plexamp", ""),
    ("foobar2000", ""),
    ("musicbee", ""),
    ("winamp", ""),
    ("aimp", ""),
    ("mediamonkey", ""),
    ("dopamine", ""),
    ("strawberry", ""),
    ("roon", ""),
];
/// Playing-tab title patterns: `{t}` is the track title and `{a}` is the artist.
const TABS: &[(&str, &str)] = &[
    ("{t} • {a}", "open.spotify.com"),
    ("{t} - youtube music", "music.youtube.com"),
    ("{t} - youtube", "www.youtube.com"),
    ("{t} by {a}", "soundcloud.com"),
];

pub fn service(app: &str) -> Option<&'static str> {
    let app = app.to_lowercase();
    MUSIC.iter().find(|(name, _)| app.contains(name)).map(|(_, host)| *host)
}
/// Browsers may report the site address as the artist when the page supplies none.
pub fn address(artist: &str) -> Option<String> {
    let host = artist.trim().trim_start_matches("https://").trim_start_matches("www.").trim_end_matches('/').to_lowercase();
    let last = host.rsplit('.').next().unwrap_or("");
    let plain = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    (host.contains('.') && host.len() < 100 && host.split('.').all(plain) && last.len() >= 2 && last.bytes().all(|b| b.is_ascii_alphabetic()))
        .then_some(host)
}
/// Classify the session from app and media metadata. A tab title can identify the service but
/// must not change the session ID.
pub fn classify(source: &mut Source, windows: &[String]) {
    if let Some(host) = service(&source.app) {
        // Apple Music can combine artist and album in the artist field when the album is empty.
        if source.album.is_empty() && let Some((artist, album)) = source.artist.clone().split_once(" — ") {
            source.artist = artist.trim().to_owned();
            source.album = album.trim().to_owned();
        }
        source.id.clone_from(&source.app);
        source.host = host.to_owned();
        source.music = true;
        return;
    }
    if source.album.is_empty() && let Some(host) = address(&source.artist) {
        source.id = format!("{}|{host}", source.app);
        source.artist = host.clone();
        source.host = host;
        return;
    }
    source.music = !source.album.is_empty() && !source.artist.is_empty();
    source.id = format!("{}|{}", source.app, if source.music { "music" } else { "media" });
    let (title, artist) = (source.title.to_lowercase(), source.artist.to_lowercase());
    if title.is_empty() {
        return;
    }
    for (pattern, host) in TABS {
        if pattern.contains("{a}") && artist.is_empty() {
            continue;
        }
        let wanted = pattern.replace("{t}", &title).replace("{a}", &artist);
        if windows.iter().any(|w| w.contains(&wanted)) {
            source.host = (*host).to_owned();
            source.music |= *host != "www.youtube.com";
            return;
        }
    }
}

/// Lowercase visible window titles for matching browser sessions.
pub fn titles() -> Vec<String> {
    unsafe extern "system" fn each(hwnd: HWND, to: LPARAM) -> BOOL {
        unsafe {
            let all = &mut *(to.0 as *mut Vec<String>);
            let mut text = [0u16; 512];
            if IsWindowVisible(hwnd).as_bool() {
                let n = GetWindowTextW(hwnd, &mut text);
                if n > 0 {
                    all.push(String::from_utf16_lossy(&text[..n as usize]).to_lowercase());
                }
            }
        }
        true.into()
    }
    let mut all = Vec::new();
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&raw mut all as isize)) };
    all
}

fn item(app: &str) -> windows::core::Result<IShellItem2> {
    unsafe { SHCreateItemFromParsingName(&HSTRING::from(format!("shell:AppsFolder\\{app}")), None::<&IBindCtx>) }
}
/// Use the Start menu name if available; otherwise derive a label from the app ID.
pub fn name(app: &str) -> String {
    if !shim(app) && let Ok(item) = item(app) && let Ok(raw) = unsafe { item.GetDisplayName(SIGDN_NORMALDISPLAY) } {
        let name = take_pwstr(raw);
        if !name.is_empty() && !name.eq_ignore_ascii_case(app) {
            return name.trim_end_matches(".exe").to_owned();
        }
    }
    if app.starts_with("308046B0AF4A39CB") {
        return "Firefox".into();
    }
    let short = app.rsplit(['\\', '!']).next().unwrap_or(app);
    let short = short.strip_suffix(".exe").or(short.strip_suffix(".EXE")).unwrap_or(short);
    let short = short.rsplit('.').next().unwrap_or(short);
    let mut letters = short.chars();
    letters.next().map_or_else(String::new, |first| first.to_uppercase().chain(letters).collect())
}
/// Lowercase executable path from the Start menu shortcut.
pub fn target(app: &str) -> Option<String> {
    let raw = unsafe { item(app).ok()?.GetString(&PKEY_Link_TargetParsingPath).ok()? };
    Some(take_pwstr(raw).to_lowercase()).filter(|path| path.ends_with(".exe") && !path.ends_with("\\electron.exe"))
}
/// A shortcut targeting the generic Electron executable does not identify the app or its icon.
fn shim(app: &str) -> bool {
    unsafe { item(app).and_then(|i| i.GetString(&PKEY_Link_TargetParsingPath)) }.is_ok_and(|raw| take_pwstr(raw).to_lowercase().ends_with("\\electron.exe"))
}

/// Return the executable path and, when available, its packaged app ID.
pub fn process(id: u32) -> Option<(String, String)> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id).ok()?;
        let mut path = [0u16; 1024];
        let mut length = path.len() as u32;
        let found = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut length);
        let mut identity = [0u16; 256];
        let mut size = identity.len() as u32;
        let packaged = windows::Win32::Storage::Packaging::Appx::GetApplicationUserModelId(handle, &mut size, Some(PWSTR(identity.as_mut_ptr())));
        let _ = CloseHandle(handle);
        found.ok()?;
        let identity = if packaged == ERROR_SUCCESS { String::from_utf16_lossy(&identity[..(size as usize).saturating_sub(1)]) } else { String::new() };
        Some((String::from_utf16_lossy(&path[..length as usize]).to_lowercase(), identity))
    }
}
pub fn owns(app: &str, target: Option<&str>, path: &str, identity: &str) -> bool {
    if !identity.is_empty() {
        return identity.eq_ignore_ascii_case(app);
    }
    let file = |p: &str| p.rsplit('\\').next().unwrap_or(p).to_lowercase();
    // A dotted app ID may end with its executable's basename.
    let last = app.rsplit(['.', '!']).next().unwrap_or(app).to_lowercase();
    if app.contains('.') && !last.is_empty() && last != "exe" && file(path).strip_suffix(".exe") == Some(&last) {
        return true;
    }
    if let Some(target) = target {
        // A browser or Electron helper may use the same executable name in a subdirectory.
        let folder = target.rsplit_once('\\').map_or("", |(folder, _)| folder);
        return path == target || !folder.is_empty() && path.starts_with(&format!("{folder}\\")) && file(path) == file(target);
    }
    let stem = file(app);
    let stem = stem.strip_suffix(".exe").unwrap_or(&stem);
    file(path).strip_suffix(".exe") == Some(stem) || app.starts_with("308046B0AF4A39CB") && file(path) == "firefox.exe"
}
pub fn running(app: &str) -> bool {
    program(app).is_some()
}
fn program(app: &str) -> Option<String> {
    use windows::Win32::System::Diagnostics::ToolHelp::*;
    let target = target(app);
    unsafe {
        let all = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut found = None;
        let mut more = Process32FirstW(all, &mut entry).is_ok();
        while more && found.is_none() {
            found = process(entry.th32ProcessID).filter(|(path, identity)| owns(app, target.as_deref(), path, identity)).map(|(path, _)| path);
            more = Process32NextW(all, &mut entry).is_ok();
        }
        let _ = CloseHandle(all);
        found
    }
}

/// Prefer the site's icon for a web source and fall back to the Windows app icon.
pub fn badge(app: &str, host: &str) -> Option<String> {
    use base64::{Engine, engine::general_purpose::STANDARD};
    let site = (service(app).is_none() && !host.ends_with(".app")).then(|| crate::net::logo(host)).flatten();
    let (kind, bytes) = match site {
        Some(bytes) if bytes.starts_with(b"\x89PNG") => ("png", bytes),
        Some(bytes) if bytes.starts_with(&[0, 0, 1, 0]) => ("x-icon", bytes),
        _ => {
            unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }
            ("png", icon(app)?)
        }
    };
    Some(format!("data:image/{kind};base64,{}", STANDARD.encode(bytes)))
}
/// Minimize the source window if it is already in front; otherwise bring it forward.
pub fn toggle(source: &Source, front: HWND) {
    let all = windows(source);
    let title = source.title.to_lowercase();
    // Prefer the foreground window, then one whose title matches the track.
    let chosen = all.iter().find(|w| w.0 == front)
        .or_else(|| all.iter().find(|w| title.len() > 2 && w.1.contains(&title)))
        .or(all.first()).map(|w| w.0);
    unsafe {
        match chosen {
            Some(hwnd) if IsHungAppWindow(hwnd).as_bool() => {}
            Some(hwnd) if hwnd == front && !IsIconic(hwnd).as_bool() => drop(ShowWindow(hwnd, SW_MINIMIZE)),
            Some(hwnd) => {
                if IsIconic(hwnd).as_bool() {
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                }
                // Windows may flash the taskbar button instead of switching focus.
                if !SetForegroundWindow(hwnd).as_bool() || GetForegroundWindow() != hwnd {
                    SwitchToThisWindow(hwnd, true);
                }
            }
            // Restarting a known player's shell entry can restore a hidden window.
            None if service(&source.app).is_some() => {
                let path = wide(&format!("shell:AppsFolder\\{}", source.app));
                ShellExecuteW(None, windows::core::w!("open"), PCWSTR(path.as_ptr()), None, None, SW_SHOWNORMAL);
            }
            None => {}
        }
    }
}
/// Enumerate the source's windows from front to back.
fn windows(source: &Source) -> Vec<(HWND, String)> {
    struct Look<'a>(&'a str, Option<String>, Vec<(HWND, String)>);
    unsafe extern "system" fn each(hwnd: HWND, to: LPARAM) -> BOOL {
        unsafe {
            let look = &mut *(to.0 as *mut Look);
            let style = WINDOW_EX_STYLE(GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32);
            // Exclude overlays and tool windows when choosing the player's main window.
            let overlay = style.0 & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT).0 != 0;
            if !IsWindowVisible(hwnd).as_bool() || overlay || GetWindowTextLengthW(hwnd) == 0 {
                return true.into();
            }
            let mut id = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut id));
            // For a packaged app hosted by a frame process, match the window's app ID.
            let named = || PropertiesSystem::SHGetPropertyStoreForWindow::<PropertiesSystem::IPropertyStore>(hwnd)
                .and_then(|p| p.GetValue(&PKEY_AppUserModel_ID)).is_ok_and(|v| v.to_string().eq_ignore_ascii_case(look.0));
            if process(id).is_some_and(|(path, identity)| owns(look.0, look.1.as_deref(), &path, &identity)) || named() {
                let mut text = [0u16; 512];
                let n = GetWindowTextW(hwnd, &mut text).max(0) as usize;
                look.2.push((hwnd, String::from_utf16_lossy(&text[..n]).to_lowercase()));
            }
        }
        true.into()
    }
    let mut look = Look(&source.app, target(&source.app), Vec::new());
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&raw mut look as isize)) };
    look.2
}
/// List candidate windows without activating any of them.
#[test]
#[ignore = "looks at the windows that are open"]
fn window_in_reach() {
    let app = std::env::var("MOONIE_APP").unwrap_or_else(|_| "com.maker.player".into());
    let at = std::time::Instant::now();
    for (hwnd, _) in windows(&Source { app, ..Default::default() }) {
        println!("{hwnd:?} {:?}", at.elapsed());
    }
}

pub fn icon(app: &str) -> Option<Vec<u8>> {
    use windows::Win32::{Graphics::{Gdi::*, Imaging::*}, System::Com::StructuredStorage::*};
    unsafe {
        let factory: IShellItemImageFactory = match item(app).and_then(|i| i.cast()) {
            Ok(entry) if !shim(app) => entry,
            _ => SHCreateItemFromParsingName(&HSTRING::from(program(app)?), None::<&IBindCtx>).ok()?,
        };
        let bitmap = factory.GetImage(SIZE { cx: 48, cy: 48 }, SIIGBF_ICONONLY).ok()?;
        let encode = || -> windows::core::Result<Vec<u8>> {
            let imaging: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
            let picture = imaging.CreateBitmapFromHBITMAP(bitmap, HPALETTE::default(), WICBitmapUsePremultipliedAlpha)?;
            let stream = CreateStreamOnHGlobal(HGLOBAL::default(), true)?;
            let encoder = imaging.CreateEncoder(&GUID_ContainerFormatPng, std::ptr::null())?;
            encoder.Initialize(&stream, WICBitmapEncoderNoCache)?;
            let mut frame = None;
            encoder.CreateNewFrame(&mut frame, std::ptr::null_mut())?;
            let frame = frame.ok_or(E_FAIL)?;
            frame.Initialize(None)?;
            let mut format = GUID_WICPixelFormat32bppBGRA;
            frame.SetPixelFormat(&mut format)?;
            let converted = WICConvertBitmapSource(&GUID_WICPixelFormat32bppBGRA, &picture)?;
            frame.WriteSource(&converted, std::ptr::null())?;
            frame.Commit()?;
            encoder.Commit()?;
            Ok(super::bytes(&stream, 1 << 20))
        };
        let png = encode();
        let _ = DeleteObject(bitmap.into());
        png.ok().filter(|png| !png.is_empty())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn made(app: &str, title: &str, artist: &str, album: &str, windows: &[&str]) -> Source {
        let mut source = Source { app: app.into(), title: title.into(), artist: artist.into(), album: album.into(), ..Default::default() };
        classify(&mut source, &windows.iter().map(|w| w.to_lowercase()).collect::<Vec<_>>());
        source
    }
    #[test]
    fn players_and_pages_are_told_apart() {
        let song = made("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Nicole Kidman", "ADÉLA", "The Provocateur", &[]);
        assert_eq!((song.host.as_str(), song.music), ("open.spotify.com", true));
        let song = made("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "Nicole Kidman", "ADÉLA — The Provocateur", "", &[]);
        assert_eq!((song.artist.as_str(), song.album.as_str(), song.host.as_str()), ("ADÉLA", "The Provocateur", "music.apple.com"));
        // A music tab and a regular page need different session IDs.
        let web = made("com.maker.player", "Dracula (with JENNIE)", "Tame Impala, JENNIE", "Dracula (with JENNIE)", &[]);
        let page = made("com.maker.player", "Someone on X", "x.com", "", &[]);
        assert!(web.music && !page.music);
        assert_ne!(web.id, page.id);
        assert_eq!((page.host.as_str(), page.id.as_str()), ("x.com", "com.maker.player|x.com"));
        // A visible tab title can identify the host but must not change the session ID.
        let front = made("Chrome", "Dracula", "Tame Impala", "Dracula", &["Dracula • Tame Impala - Google Chrome"]);
        let behind = made("Chrome", "Dracula", "Tame Impala", "Dracula", &["Inbox - Google Chrome"]);
        assert_eq!(front.host, "open.spotify.com");
        assert_eq!(front.id, behind.id);
        let video = made("Chrome", "How to bake", "Baker", "", &["How to bake - YouTube - Google Chrome"]);
        assert_eq!((video.host.as_str(), video.music), ("www.youtube.com", false));
    }
    #[test]
    fn addresses() {
        assert_eq!(address("x.com").as_deref(), Some("x.com"));
        assert_eq!(address("www.Twitch.tv").as_deref(), Some("twitch.tv"));
        for artist in ["St. Vincent", "will.i.am, x", "R.E.M.", "", "Mr. Oizo", "ADÉLA", "2.0"] {
            assert_eq!(address(artist), None, "{artist}");
        }
    }
    #[test]
    fn process_ownership() {
        assert!(owns("Spotify.exe", None, r"c:\users\me\appdata\roaming\spotify\spotify.exe", ""));
        assert!(owns("Chrome", None, r"c:\program files\google\chrome\application\chrome.exe", ""));
        assert!(owns("com.maker.player", Some(r"c:\program files\player\player.exe"), r"c:\program files\player\runtime\inner\player.exe", ""));
        assert!(!owns("com.maker.player", Some(r"c:\program files\player\player.exe"), r"c:\program files\player\resources\helper\player.helper.exe", ""));
        assert!(owns("com.maker.player", None, r"c:\program files\player\runtime\inner\player.exe", ""));
        assert!(!owns("Spotify.exe", None, r"c:\x\spotifyhelper.exe", ""));
    }
}
