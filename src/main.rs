#![cfg_attr(not(test), windows_subsystem = "windows")]
//! Windows entry point for the desktop companion.
mod app;
mod dictation;
mod display;
mod geometry;
mod identity;
mod insert;
mod media;
mod model;
mod net;
mod store;
mod surface;
mod tray;
mod util;
mod voice;
mod watch;
mod web;
mod words;

use windows::{
    Win32::{
        Foundation::*,
        System::{Com::*, Threading::*},
        UI::{HiDpi::*, WindowsAndMessaging::*},
    },
    core::HSTRING,
};

fn main() {
    let home = store::folder();
    std::panic::set_hook(Box::new(|info| store::note(&info.to_string())));
    identity::name();
    unsafe {
        // Register the Start menu entry without launching the dock.
        if std::env::args().any(|a| a == "--entry") {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            identity::entry();
            return;
        }
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        // Only one instance owns a settings folder. A second launch opens the first instance's
        // settings.
        let name = format!("Local\\Moonie.{:016x}", util::fnv(home.to_string_lossy().to_lowercase().as_bytes()));
        let Ok(alone) = CreateMutexW(None, false, &HSTRING::from(name)) else { return };
        let wait = if std::env::args().any(|a| a == "--again") { 10000 } else { 0 };
        if !matches!(WaitForSingleObject(alone, wait), WAIT_OBJECT_0 | WAIT_ABANDONED) {
            surface::call_other(&home);
            return;
        }
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
    identity::entry();
    if let Err(error) = app::run() {
        let text = util::wide(&format!("{} ({:08X})", error.message(), error.code().0));
        if std::env::var_os("MOONIE_HOME").is_none() {
            unsafe { MessageBoxW(None, windows::core::PCWSTR(text.as_ptr()), windows::core::w!("Moonie"), MB_ICONERROR) };
        } else {
            eprintln!("{error}");
        }
        std::process::exit(1);
    }
    // The UI loop has ended. Exit before background media and COM callbacks can run during
    // teardown.
    let _ = unsafe { TerminateProcess(GetCurrentProcess(), 0) };
}
