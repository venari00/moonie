//! Windows app identity for search, the Start menu and the dock window.
use windows::{
    Win32::{
        Storage::EnhancedStorage::PKEY_AppUserModel_ID,
        System::Com::{StructuredStorage::PROPVARIANT, *},
        UI::Shell::{PropertiesSystem::IPropertyStore, *},
    },
    core::{HSTRING, Interface, Result, w},
};
use std::path::{Path, PathBuf};

const ID: &str = "Moonie.Desktop";

pub fn name() {
    let _ = unsafe { SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(ID)) };
}
/// Register a Start menu shortcut on first launch and update its target if the executable moves.
pub fn entry() {
    // Debug builds and alternate settings directories must not replace the installed shortcut.
    if cfg!(debug_assertions) || std::env::var_os("MOONIE_HOME").is_some() {
        return;
    }
    let (Ok(program), Some(roaming)) = (std::env::current_exe(), std::env::var_os("APPDATA")) else { return };
    let link = PathBuf::from(roaming).join("Microsoft\\Windows\\Start Menu\\Programs\\Moonie.lnk");
    if !target(&link).is_ok_and(|old| old.eq_ignore_ascii_case(&program.to_string_lossy())) {
        let _ = write(&link, &program);
    }
    crate::tray::follow();
}
fn target(link: &Path) -> Result<String> {
    unsafe {
        let shell: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        shell.cast::<IPersistFile>()?.Load(&HSTRING::from(link), STGM_READ)?;
        let mut path = [0u16; 1024];
        shell.GetPath(&mut path, std::ptr::null_mut(), 0)?;
        Ok(String::from_utf16_lossy(path.split(|c| *c == 0).next().unwrap_or(&[])))
    }
}
fn write(link: &Path, program: &Path) -> Result<()> {
    unsafe {
        let shell: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        shell.SetPath(&HSTRING::from(program))?;
        if let Some(folder) = program.parent() {
            shell.SetWorkingDirectory(&HSTRING::from(folder))?;
        }
        shell.SetIconLocation(&HSTRING::from(program), 0)?;
        shell.SetDescription(w!("Moonie"))?;
        let store: IPropertyStore = shell.cast()?;
        store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(ID))?;
        store.Commit()?;
        shell.cast::<IPersistFile>()?.Save(&HSTRING::from(link), true)
    }
}

#[test]
fn an_entry_points_at_its_program() {
    unsafe { let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED); }
    let link = std::env::temp_dir().join(format!("moonie-entry-{}.lnk", std::process::id()));
    let program = std::env::current_exe().unwrap();
    write(&link, &program).unwrap();
    let found = target(&link).unwrap();
    let _ = std::fs::remove_file(&link);
    assert!(found.eq_ignore_ascii_case(&program.to_string_lossy()), "{found}");
}
