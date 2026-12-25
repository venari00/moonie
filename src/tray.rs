//! Windows tray menus, media-source selection and per-user startup registration.
use crate::{app::{self, Event}, util::wide, words::own};
use windows::{
    Win32::{
        Foundation::*,
        System::{LibraryLoader::*, Registry::*},
        UI::{Shell::*, WindowsAndMessaging::*},
    },
    core::{PCSTR, PCWSTR, w},
};

#[derive(Debug)]
pub enum Click {
    Settings,
    Menu,
    /// Explorer restarted; register the tray icon again.
    Lost,
}
pub enum Choice {
    Settings,
    Quit,
}
pub enum Pick {
    Source(usize),
    Keep,
}
pub const MESSAGE: u32 = WM_APP + 1;

fn data(hwnd: HWND) -> NOTIFYICONDATAW {
    NOTIFYICONDATAW { cbSize: size_of::<NOTIFYICONDATAW>() as u32, hWnd: hwnd, uID: 1, ..Default::default() }
}
pub fn icon(size: SYSTEM_METRICS_INDEX) -> HICON {
    unsafe {
        let module = GetModuleHandleW(None).unwrap_or_default();
        let (w, h) = (GetSystemMetrics(size), GetSystemMetrics(size));
        LoadImageW(Some(module.into()), PCWSTR(1 as _), IMAGE_ICON, w, h, LR_DEFAULTCOLOR).map(|h| HICON(h.0)).unwrap_or_default()
    }
}
pub fn add(hwnd: HWND) {
    let mut data = data(hwnd);
    data.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP | NIF_SHOWTIP;
    data.uCallbackMessage = MESSAGE;
    data.hIcon = icon(SM_CXSMICON);
    for (to, from) in data.szTip.iter_mut().zip("Moonie".encode_utf16()) {
        *to = from;
    }
    unsafe {
        let _ = Shell_NotifyIconW(NIM_ADD, &data);
        data.Anonymous.uVersion = NOTIFYICON_VERSION_4;
        let _ = Shell_NotifyIconW(NIM_SETVERSION, &data);
    }
}
pub fn remove(hwnd: HWND) {
    let _ = unsafe { Shell_NotifyIconW(NIM_DELETE, &data(hwnd)) };
}
pub fn clicked(event: u32) {
    match event {
        NIN_SELECT | 0x401 => app::post(Event::Tray(Click::Settings)),
        WM_CONTEXTMENU => app::post(Event::Tray(Click::Menu)),
        _ => {}
    }
}

fn dark() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| unsafe {
        let Ok(theme) = LoadLibraryExW(w!("uxtheme.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32) else { return };
        if let Some(mode) = GetProcAddress(theme, PCSTR(135 as _)) {
            // SetPreferredAppMode(AllowDark)
            let mode: extern "system" fn(i32) -> i32 = std::mem::transmute(mode);
            mode(1);
        }
    });
}
fn popup(hwnd: HWND, at: POINT, flags: TRACK_POPUP_MENU_FLAGS, build: impl FnOnce(HMENU)) -> usize {
    dark();
    unsafe {
        let Ok(menu) = CreatePopupMenu() else { return 0 };
        build(menu);
        // The menu closes on a click elsewhere only if its window is in front.
        let before = GetForegroundWindow();
        let _ = SetForegroundWindow(hwnd);
        let picked = TrackPopupMenuEx(menu, (TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON | flags).0, at.x, at.y, hwnd, None).0;
        if GetForegroundWindow() == hwnd && !before.is_invalid() {
            let _ = SetForegroundWindow(before);
        }
        let _ = DestroyMenu(menu);
        picked as usize
    }
}
fn row(menu: HMENU, id: usize, text: &str, radio: bool, checked: bool) {
    // Escape ampersands so media titles cannot create menu shortcuts.
    let mut text = wide(&crate::util::clip(text, 120).replace('&', "&&").replace('\t', " "));
    let info = MENUITEMINFOW {
        cbSize: size_of::<MENUITEMINFOW>() as u32,
        fMask: MIIM_ID | MIIM_STRING | MIIM_STATE | MIIM_FTYPE,
        fType: if radio { MFT_RADIOCHECK } else { MFT_STRING },
        fState: if checked { MFS_CHECKED } else { MFS_ENABLED },
        wID: id as u32,
        dwTypeData: windows::core::PWSTR(text.as_mut_ptr()),
        ..Default::default()
    };
    let _ = unsafe { InsertMenuItemW(menu, u32::MAX, true, &info) };
}
pub fn menu(hwnd: HWND) -> Option<Choice> {
    let mut at = POINT::default();
    let _ = unsafe { GetCursorPos(&mut at) };
    let started = startup();
    let picked = popup(hwnd, at, TPM_BOTTOMALIGN, |menu| {
        row(menu, 1, own("settings"), false, false);
        row(menu, 2, own("startup"), false, started);
        let _ = unsafe { AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null()) };
        row(menu, 3, own("quit"), false, false);
    });
    match picked {
        1 => Some(Choice::Settings),
        2 => {
            set_startup(!started);
            None
        }
        3 => Some(Choice::Quit),
        _ => None,
    }
}
pub fn sources(hwnd: HWND, at: POINT, rows: &[(String, String)], current: &str, keep: &str, pinned: bool) -> Option<Pick> {
    let picked = popup(hwnd, at, TPM_LEFTALIGN, |menu| {
        for (i, (id, text)) in rows.iter().enumerate() {
            row(menu, i + 1, text, true, id == current);
        }
        let _ = unsafe { AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null()) };
        row(menu, rows.len() + 1, keep, false, pinned);
    });
    match picked {
        0 => None,
        n if n <= rows.len() => Some(Pick::Source(n - 1)),
        _ => Some(Pick::Keep),
    }
}

const RUN: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
fn command() -> String {
    format!("\"{}\"", std::env::current_exe().unwrap_or_default().display())
}
/// Only report startup enabled when the Run entry points to this executable.
pub fn startup() -> bool {
    entry().is_some_and(|there| there.eq_ignore_ascii_case(&command()))
}
/// Update an existing startup entry if the executable moved; never enable startup on a fresh
/// install.
pub fn follow() {
    if entry().is_some_and(|there| !there.eq_ignore_ascii_case(&command())) {
        set_startup(true);
    }
}
fn entry() -> Option<String> {
    let mut text = [0u16; 1024];
    let mut size = size_of_val(&text) as u32;
    let found = unsafe { RegGetValueW(HKEY_CURRENT_USER, RUN, w!("Moonie"), RRF_RT_REG_SZ, None, Some(text.as_mut_ptr().cast()), Some(&mut size)) };
    (found == ERROR_SUCCESS).then(|| String::from_utf16_lossy(&text[..(size as usize / 2).saturating_sub(1)]))
}
fn set_startup(on: bool) {
    let text = wide(&command());
    unsafe {
        if on {
            let _ = RegSetKeyValueW(HKEY_CURRENT_USER, RUN, w!("Moonie"), REG_SZ.0, Some(text.as_ptr().cast()), (text.len() * 2) as u32);
        } else {
            let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN, w!("Moonie"));
        }
    }
}
/// Restart the process if the WebView browser process exits.
pub fn restart() {
    crate::store::note("the browser engine ended; starting again");
    if let Ok(program) = std::env::current_exe() {
        let _ = std::process::Command::new(program).arg("--again").spawn();
    }
    unsafe { PostQuitMessage(1) };
}
