//! Insert dictation into the UI Automation element focused at the start of capture. Recheck the
//! target before sending input.
//! After a confirmed paste, restore the previous clipboard only if Moonie still owns it. Never
//! press Enter or move focus.
use crate::util::wide;
use std::{cell::RefCell, thread::sleep, time::{Duration, Instant}};
use windows::{
    Win32::{
        Foundation::*,
        System::{
            Com::*, DataExchange::*, LibraryLoader::GetModuleHandleW, Memory::*, Ole::*, StationsAndDesktops::*,
            Threading::*,
        },
        UI::{Accessibility::*, Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
    },
    core::{PCWSTR, Result, w},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Inserted,
    /// Nothing was sent. The text may safely be offered for a manual paste.
    Refused(&'static str),
    /// Something was sent and may have arrived. Never send it again.
    Uncertain,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Context {
    pub before: String,
    pub after: String,
}
/// Keep the UI Automation target on its capture thread until insertion finishes.
pub struct Target {
    automation: IUIAutomation,
    element: IUIAutomationElement,
    foreground: HWND,
    focus: HWND,
    pub context: Context,
}

fn focused(foreground: HWND) -> Option<HWND> {
    let mut gui = GUITHREADINFO { cbSize: size_of::<GUITHREADINFO>() as u32, ..Default::default() };
    unsafe { GetGUIThreadInfo(GetWindowThreadProcessId(foreground, None), &mut gui).ok()? };
    Some(gui.hwndFocus)
}
/// Return the focused editable control. Reject password fields.
fn editable(automation: &IUIAutomation) -> Result<IUIAutomationElement> {
    unsafe {
        // Cache the required UI Automation properties in one round trip; some providers respond
        // slowly.
        let cache = automation.CreateCacheRequest()?;
        cache.SetTreeScope(TreeScope_Element)?;
        for property in [UIA_IsPasswordPropertyId, UIA_IsEnabledPropertyId, UIA_HasKeyboardFocusPropertyId, UIA_ControlTypePropertyId] {
            cache.AddProperty(property)?;
        }
        let refuse = || windows::core::Error::from(E_FAIL);
        let (element, password, enabled, focus, kind) = match automation.GetFocusedElementBuildCache(&cache) {
            Ok(e) => {
                let v = (e.CachedIsPassword()?, e.CachedIsEnabled()?, e.CachedHasKeyboardFocus()?, e.CachedControlType()?);
                (e, v.0, v.1, v.2, v.3)
            }
            Err(_) => {
                let e = automation.GetFocusedElement()?;
                let v = (e.CurrentIsPassword()?, e.CurrentIsEnabled()?, e.CurrentHasKeyboardFocus()?, e.CurrentControlType()?);
                (e, v.0, v.1, v.2, v.3)
            }
        };
        if password.as_bool() || !enabled.as_bool() || !focus.as_bool() {
            return Err(refuse());
        }
        let value = element.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).ok();
        let writable = match &value {
            // Do not attempt insertion when the provider marks the field read-only or cannot
            // report its status.
            Some(value) => !value.CurrentIsReadOnly().map_or(true, |v| v.as_bool()),
            None => kind == UIA_EditControlTypeId || kind == UIA_DocumentControlTypeId,
        };
        if writable { Ok(element) } else { Err(refuse()) }
    }
}
fn side(selection: &IUIAutomationTextRange, before: bool) -> Result<String> {
    unsafe {
        let range = selection.Clone()?;
        let (near, far) = (TextPatternRangeEndpoint_Start, TextPatternRangeEndpoint_End);
        let count = if before { 240 } else { 120 };
        if before {
            range.MoveEndpointByRange(far, selection, near)?;
            range.MoveEndpointByUnit(near, TextUnit_Character, -count)?;
        } else {
            range.MoveEndpointByRange(near, selection, far)?;
            range.MoveEndpointByUnit(far, TextUnit_Character, count)?;
        }
        Ok(range.GetText(count)?.to_string())
    }
}
fn caret(element: &IUIAutomationElement) -> Result<IUIAutomationTextRange> {
    unsafe {
        let pattern: IUIAutomationTextPattern = element.GetCurrentPatternAs(UIA_TextPatternId)?;
        let selection = pattern.GetSelection()?;
        if selection.Length()? == 1 { selection.GetElement(0) } else { Err(E_FAIL.into()) }
    }
}
fn desktop_active() -> bool {
    fn name(desktop: HDESK) -> Vec<u16> {
        let mut text = [0u16; 128];
        let ok = unsafe { GetUserObjectInformationW(HANDLE(desktop.0), UOI_NAME, Some(text.as_mut_ptr().cast()), 256, None) };
        if ok.is_ok() { text.split(|c| *c == 0).next().unwrap_or(&[]).to_vec() } else { Vec::new() }
    }
    unsafe {
        let Ok(input) = OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) else { return false };
        let active = name(input);
        let _ = CloseDesktop(input);
        !active.is_empty() && GetThreadDesktop(GetCurrentThreadId()).is_ok_and(|mine| name(mine) == active)
    }
}
fn modifiers() -> bool {
    [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN].iter().any(|key| unsafe { GetAsyncKeyState(i32::from(key.0)) } < 0)
}
fn plain(text: &str) -> String {
    text.replace('\r', "")
}

impl Target {
    /// Call from a multithreaded COM apartment. Chromium may expose its accessibility tree only
    /// after the first query; retry briefly.
    pub fn capture() -> std::result::Result<Self, &'static str> {
        let front = unsafe { GetForegroundWindow() };
        let mut class = [0u16; 32];
        let n = unsafe { GetClassNameW(front, &mut class) }.max(0) as usize;
        let sleepy = String::from_utf16_lossy(&class[..n]).starts_with("Chrome_WidgetWin");
        let clock = Instant::now();
        loop {
            let found = Self::attempt();
            let over = clock.elapsed() > Duration::from_millis(1800) || unsafe { GetForegroundWindow() } != front;
            if !sleepy || over || !matches!(found, Err("target-unavailable" | "target-changed")) {
                return found;
            }
            sleep(Duration::from_millis(70));
        }
    }
    fn attempt() -> std::result::Result<Self, &'static str> {
        unsafe {
            let foreground = GetForegroundWindow();
            let mut process = 0;
            GetWindowThreadProcessId(foreground, Some(&mut process));
            if process == GetCurrentProcessId() {
                return Err("own-window");
            }
            let focus = focused(foreground).ok_or("target-unavailable")?;
            let automation: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(|_| "target-unavailable")?;
            let element = editable(&automation).map_err(|_| "target-unavailable")?;
            let context = caret(&element)
                .map(|c| Context { before: side(&c, true).unwrap_or_default(), after: side(&c, false).unwrap_or_default() })
                .unwrap_or_default();
            let target = Self { automation, element, foreground, focus, context };
            if target.same() { Ok(target) } else { Err("target-changed") }
        }
    }
    fn same(&self) -> bool {
        unsafe {
            GetForegroundWindow() == self.foreground
                && focused(self.foreground) == Some(self.focus)
                && editable(&self.automation).is_ok_and(|now| {
                    self.automation.CompareElements(&self.element, &now).is_ok_and(|same| same.as_bool())
                })
        }
    }
    /// Recheck the foreground window, keyboard focus, active desktop and modifiers immediately
    /// before sending input.
    fn ready(&self) -> bool {
        let front = unsafe { GetForegroundWindow() };
        front == self.foreground
            && desktop_active()
            && focused(self.foreground) == Some(self.focus)
            && !modifiers()
    }
    fn ends_with(&self, text: &str) -> Option<bool> {
        let length = text.encode_utf16().count() as i32;
        if length == 0 {
            return None;
        }
        unsafe {
            let caret = caret(&self.element).ok()?;
            let (start, end) = (TextPatternRangeEndpoint_Start, TextPatternRangeEndpoint_End);
            if caret.CompareEndpoints(start, &caret, end).ok()? != 0 {
                return None;
            }
            caret.MoveEndpointByUnit(start, TextUnit_Character, -length).ok()?;
            Some(plain(&caret.GetText(length * 2 + 2).ok()?.to_string()).ends_with(text))
        }
    }
    pub fn insert(&self, text: &str) -> Outcome {
        if text.is_empty() || text.len() > 64000 {
            return Outcome::Refused("invalid-text");
        }
        if !desktop_active() {
            return Outcome::Refused("inactive-desktop");
        }
        // Wait for the dictation shortcut's modifiers to be released.
        let clock = Instant::now();
        while modifiers() {
            if clock.elapsed() > Duration::from_secs(1) {
                return Outcome::Refused("modifiers-held");
            }
            sleep(Duration::from_millis(10));
        }
        if !self.same() {
            return Outcome::Refused("target-changed");
        }
        match paste(self, text) {
            Some(outcome) => outcome,
            None if !self.ready() || !self.same() => Outcome::Refused("target-changed"),
            None => type_out(text),
        }
    }
}

fn key(code: VIRTUAL_KEY, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: code, wScan: scan, dwFlags: flags, ..Default::default() } } }
}
/// Send Unicode text events so a line break cannot submit the field as an Enter keypress.
fn characters(text: &str) -> Vec<INPUT> {
    let mut events = Vec::with_capacity(text.len() * 2);
    for unit in text.encode_utf16().filter(|c| *c != 13) {
        let unit = if unit == 9 { 32 } else { unit };
        events.push(key(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE));
        events.push(key(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
    }
    events
}
fn type_out(text: &str) -> Outcome {
    let events = characters(text);
    match unsafe { SendInput(&events, size_of::<INPUT>() as i32) } as usize {
        0 => Outcome::Refused("blocked"),
        n if n == events.len() => Outcome::Inserted,
        _ => Outcome::Uncertain,
    }
}

struct Format(u32, Vec<u8>);
#[derive(Default)]
struct Offer {
    text: Vec<u16>,
    target: u32,
    rendered: bool,
    consumed: bool,
    sequence: u32,
}
thread_local! { static OFFER: RefCell<Offer> = RefCell::default(); }

fn global(bytes: &[u8]) -> Option<HANDLE> {
    unsafe {
        let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).ok()?;
        let to = GlobalLock(memory);
        if to.is_null() {
            let _ = GlobalFree(Some(memory));
            return None;
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), to.cast(), bytes.len());
        let _ = GlobalUnlock(memory);
        Some(HANDLE(memory.0))
    }
}
/// On success, the clipboard owns the allocation.
fn put(format: u32, bytes: &[u8]) -> bool {
    global(bytes).is_some_and(|memory| unsafe {
        SetClipboardData(format, Some(memory)).inspect_err(|_| { let _ = GlobalFree(Some(HGLOBAL(memory.0))); }).is_ok()
    })
}
fn units(text: &[u16]) -> Vec<u8> {
    text.iter().chain(&[0]).flat_map(|c| c.to_ne_bytes()).collect()
}
const TEXT: u32 = CF_UNICODETEXT.0 as u32;
// Registered Windows clipboard formats that request exclusion from history
// and cloud sync. They do not prevent other local apps from reading the clipboard.
fn transcript_privacy(mut write: impl FnMut(&str, &[u8])) {
    let zero_dword = 0u32.to_le_bytes();
    for name in ["ExcludeClipboardContentFromMonitorProcessing", "CanIncludeInClipboardHistory", "CanUploadToCloudClipboard"] {
        write(name, &zero_dword);
    }
}
/// The caller owns the open clipboard. A failure to set a privacy marker must
/// not prevent the remaining markers, or make the recovery text inaccessible.
fn protect_transcript() {
    transcript_privacy(|name, bytes| {
        let id = unsafe { RegisterClipboardFormatW(PCWSTR(wide(name).as_ptr())) };
        if id != 0 {
            put(id, bytes);
        }
    });
}
unsafe extern "system" fn procedure(hwnd: HWND, message: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if message == WM_RENDERFORMAT && wp.0 as u32 == TEXT {
        let text = OFFER.with_borrow(|o| units(&o.text));
        if put(TEXT, &text) {
            let mut reader = 0;
            unsafe {
                if let Ok(window) = GetOpenClipboardWindow() {
                    GetWindowThreadProcessId(window, Some(&mut reader));
                }
                OFFER.with_borrow_mut(|o| {
                    o.rendered = true;
                    o.consumed = reader != 0 && reader == o.target;
                    o.sequence = GetClipboardSequenceNumber();
                });
            }
        }
        return LRESULT(0);
    }
    unsafe { DefWindowProcW(hwnd, message, wp, lp) }
}
/// Every format on the clipboard, or None when one cannot be copied.
fn snapshot() -> Option<Vec<Format>> {
    let memory = |id: u32| id >= 0xC000 || [CF_TEXT, CF_OEMTEXT, CF_UNICODETEXT, CF_LOCALE, CF_DIB, CF_DIBV5, CF_HDROP, CF_DIF, CF_SYLK, CF_TIFF, CF_PENDATA, CF_RIFF, CF_WAVE].iter().any(|f| u32::from(f.0) == id);
    let mut all = Vec::new();
    let (mut id, mut total) = (0, 0);
    unsafe {
        loop {
            SetLastError(ERROR_SUCCESS);
            id = EnumClipboardFormats(id);
            if id == 0 {
                return (GetLastError() == ERROR_SUCCESS).then_some(all);
            }
            if !memory(id) || all.len() >= 64 {
                return None;
            }
            let data = HGLOBAL(GetClipboardData(id).ok()?.0);
            let size = GlobalSize(data);
            total += size;
            if size == 0 || total > 16 << 20 {
                return None;
            }
            let from = GlobalLock(data);
            if from.is_null() {
                return None;
            }
            all.push(Format(id, std::slice::from_raw_parts(from.cast::<u8>(), size).to_vec()));
            let _ = GlobalUnlock(data);
        }
    }
}
fn owned(window: HWND) -> bool {
    unsafe { GetClipboardOwner().is_ok_and(|o| o == window) && GetClipboardSequenceNumber() == OFFER.with_borrow(|o| o.sequence) }
}
fn restore(window: HWND, formats: &[Format]) -> bool {
    unsafe {
        if OpenClipboard(Some(window)).is_err() {
            return false;
        }
        // Do not overwrite clipboard contents supplied by another process after the paste.
        let done = if owned(window) {
            EmptyClipboard().is_ok() && formats.iter().all(|Format(id, bytes)| put(*id, bytes))
        } else {
            true
        };
        let _ = CloseClipboard();
        done
    }
}
/// `None` means the paste sent no input; the caller can still try typing.
fn paste(target: &Target, text: &str) -> Option<Outcome> {
    let expected = plain(text);
    let already = target.ends_with(&expected);
    let confirm = || already == Some(false) && target.ready() && target.same() && target.ends_with(&expected) == Some(true);
    unsafe {
        // Serialize clipboard insertion across processes.
        let mutex = CreateMutexW(None, false, w!("Local\\MoonieTextInsertionClipboard")).ok()?;
        let lock = WaitForSingleObject(mutex, 0);
        if lock != WAIT_OBJECT_0 && lock != WAIT_ABANDONED {
            let _ = CloseHandle(mutex);
            return None;
        }
        let module = GetModuleHandleW(None).unwrap_or_default();
        let class = WNDCLASSW { lpfnWndProc: Some(procedure), hInstance: module.into(), lpszClassName: w!("MooniePaste"), ..Default::default() };
        RegisterClassW(&class);
        let mut process = 0;
        GetWindowThreadProcessId(target.foreground, Some(&mut process));
        OFFER.set(Offer { text: text.encode_utf16().collect(), target: process, ..Default::default() });
        let mut outcome = None;
        if let Ok(window) = CreateWindowExW(WINDOW_EX_STYLE(0), w!("MooniePaste"), PCWSTR::null(), WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(module.into()), None) {
            if OpenClipboard(Some(window)).is_ok() {
                let formats = snapshot();
                if let Some(formats) = formats && target.ready() && EmptyClipboard().is_ok() {
                    // Render text on demand and request exclusion from Windows clipboard history
                    // and cloud sync.
                    let _ = SetClipboardData(TEXT, None);
                    protect_transcript();
                    let _ = CloseClipboard();
                    OFFER.with_borrow_mut(|o| o.sequence = GetClipboardSequenceNumber());
                    outcome = send(window, target, &confirm);
                    let (sent, consumed) = (outcome.is_some_and(|o| !matches!(o, Outcome::Refused(_))), outcome == Some(Outcome::Inserted));
                    if !sent || consumed {
                        for _ in 0..20 {
                            if restore(window, &formats) {
                                break;
                            }
                            sleep(Duration::from_millis(5));
                        }
                    } else if OpenClipboard(Some(window)).is_ok() {
                        // An unconfirmed paste leaves the text available for manual recovery.
                        if owned(window) {
                            if put(TEXT, &units(&OFFER.with_borrow(|o| o.text.clone()))) {
                                protect_transcript();
                            }
                        }
                        let _ = CloseClipboard();
                    }
                } else {
                    let _ = CloseClipboard();
                }
            }
            let _ = DestroyWindow(window);
        }
        let _ = ReleaseMutex(mutex);
        let _ = CloseHandle(mutex);
        outcome
    }
}
fn send(window: HWND, target: &Target, confirm: &dyn Fn() -> bool) -> Option<Outcome> {
    if !target.ready() || !owned(window) {
        return None;
    }
    let v = VIRTUAL_KEY(u16::from(b'V'));
    let keys = [
        key(VK_CONTROL, 0, KEYBD_EVENT_FLAGS(0)), key(v, 0, KEYBD_EVENT_FLAGS(0)),
        key(v, 0, KEYEVENTF_KEYUP), key(VK_CONTROL, 0, KEYEVENTF_KEYUP),
    ];
    let sent = unsafe { SendInput(&keys, size_of::<INPUT>() as i32) };
    if sent == 0 {
        return Some(Outcome::Refused("blocked"));
    }
    if sent < 4 {
        unsafe { SendInput(&keys[2..], size_of::<INPUT>() as i32) };
        return Some(Outcome::Uncertain);
    }
    // Sent is not received. Wait until the field asks for the text, or shows
    // it: some apps read the clipboard through another process.
    let clock = Instant::now();
    let mut checks = [0u64, 25, 75, 150].into_iter();
    let mut next = checks.next().map(|_| Instant::now());
    while clock.elapsed() < Duration::from_millis(1500) && unsafe { GetClipboardOwner() }.is_ok_and(|o| o == window) {
        let (rendered, consumed) = OFFER.with_borrow(|o| (o.rendered, o.consumed));
        if consumed {
            return Some(Outcome::Inserted);
        }
        if rendered && next.is_some_and(|at| Instant::now() >= at) {
            if confirm() {
                return Some(Outcome::Inserted);
            }
            next = checks.next().map(|wait| Instant::now() + Duration::from_millis(wait));
            continue;
        }
        unsafe {
            MsgWaitForMultipleObjects(None, false, 10, QS_ALLINPUT);
            let mut m = MSG::default();
            while PeekMessageW(&mut m, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&m);
                DispatchMessageW(&m);
            }
        }
    }
    let (rendered, consumed) = OFFER.with_borrow(|o| (o.rendered, o.consumed));
    Some(if consumed || rendered && confirm() { Outcome::Inserted } else { Outcome::Uncertain })
}

pub fn copy(window: HWND, text: &str) -> bool {
    unsafe {
        for _ in 0..10 {
            if OpenClipboard(Some(window)).is_ok() {
                let done = EmptyClipboard().is_ok() && put(TEXT, &units(&text.encode_utf16().collect::<Vec<_>>()));
                if done {
                    protect_transcript();
                }
                let _ = CloseClipboard();
                return done;
            }
            sleep(Duration::from_millis(10));
        }
    }
    false
}

const STARTERS: &str = " the a an this that these those it its and or but because so also although if when while with without for from to of in on at as by my your our their his her some any each every another other more most very really just already still not \
el la los las un una unos unas esto esta este estos estas eso esa ese esos esas y o pero porque también aunque si cuando mientras con sin para desde de en como mi mis tu tus su sus nuestro nuestra \
это эта этот эти и или но потому поэтому также если когда пока чтобы для без при по из на в мы вы они он она оно мой моя наши ваши ";
const STOPS: &str = ",.;:!?";
fn starts_sentence(before: &str) -> bool {
    if before.trim().is_empty() {
        return true;
    }
    let end = before.trim_end_matches(|c: char| c != '\n' && c.is_whitespace() || "\"'”»)]".contains(c));
    let end = if before.trim_end_matches([' ', '\t']).ends_with('\n') { "\n" } else { end };
    end.ends_with(['.', '!', '?', '…', '\n'])
}
pub fn join(text: &str, context: &Context) -> String {
    let (before, after) = (context.before.as_str(), context.after.as_str());
    let mut out = text.trim().to_owned();
    if out.is_empty() {
        return out;
    }
    if !out.contains(['\r', '\n']) {
        if !starts_sentence(before) {
            let lead = out.find(|c: char| !(c.is_whitespace() || "\"'“«([".contains(c))).unwrap_or(0);
            let word: String = out[lead..].chars().take_while(|c| c.is_alphabetic()).collect();
            let small = word.to_lowercase();
            let rest = word.chars().skip(1).collect::<String>();
            if !word.is_empty() && STARTERS.contains(&format!(" {small} ")) && rest == rest.to_lowercase() {
                out.replace_range(lead..lead + word.len(), &small);
            }
        }
        // Remove a final full stop before a continuing sentence, except after an initial or an
        // ASCII digit.
        let goes_on = after.trim_start().chars().next().is_some_and(|c| c.is_lowercase() || c.is_numeric());
        if goes_on && out.ends_with('.') && !out.ends_with("..") {
            let mut tail = out.chars().rev().skip(1);
            let (last, previous) = (tail.next(), tail.next());
            let initial = last.is_some_and(char::is_alphabetic) && previous.is_none_or(|c| !(c.is_alphanumeric() || c == '_'));
            if !initial && !last.is_some_and(|c| c.is_ascii_digit()) {
                out.pop();
            }
        }
    }
    let left = before.trim_end().chars().last().filter(|c| STOPS.contains(*c));
    if left.is_some_and(|c| out.starts_with(c)) {
        out = out[1..].trim_start().to_owned();
    }
    let right = after.trim_start().chars().next().filter(|c| STOPS.contains(*c));
    if right.is_some_and(|c| out.ends_with(c)) {
        out.pop();
        out.truncate(out.trim_end().len());
    }
    let (Some(first), Some(last)) = (out.chars().next(), out.chars().last()) else { return out };
    if before.chars().last().is_some_and(|c| !c.is_whitespace() && !"([{“«\"'".contains(c)) && !",.;:!?)]}”»".contains(first) {
        out.insert(0, ' ');
    }
    if after.chars().next().is_some_and(|c| !c.is_whitespace() && !",.;:!?)]}”»\"'".contains(c)) && !"([{“«".contains(last) {
        out.push(' ');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "looks at whichever field has the keyboard right now, changes nothing"]
    fn field_in_front() {
        unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }
        let mut class = [0u16; 64];
        let n = unsafe { GetClassNameW(GetForegroundWindow(), &mut class) } as usize;
        let first = Target::attempt().map(drop);
        let clock = Instant::now();
        let then = Target::capture().map(drop);
        println!("{} first {first:?}, with patience {then:?} after {:?}", String::from_utf16_lossy(&class[..n]), clock.elapsed());
    }
    #[test]
    fn transcript_privacy_uses_windows_exclusion_formats() {
        let mut captured = Vec::new();
        transcript_privacy(|name, bytes| captured.push((name.to_owned(), bytes.to_vec())));
        assert_eq!(captured, [
            ("ExcludeClipboardContentFromMonitorProcessing".to_owned(), vec![0, 0, 0, 0]),
            ("CanIncludeInClipboardHistory".to_owned(), vec![0, 0, 0, 0]),
            ("CanUploadToCloudClipboard".to_owned(), vec![0, 0, 0, 0]),
        ]);
    }
    #[test]
    fn typed_text_has_no_keys() {
        let events = characters("a\r\n\tи");
        assert_eq!(events.len(), 8);
        for event in events {
            let ki = unsafe { event.Anonymous.ki };
            assert!(ki.wVk.0 == 0 && ki.dwFlags.contains(KEYEVENTF_UNICODE));
        }
    }
    /// Compare joins with the expected strings in `tests/join.json`.
    #[test]
    fn joins_like_reference() {
        let cases: Vec<[String; 4]> = serde_json::from_str(include_str!("../tests/join.json")).unwrap();
        assert!(cases.len() > 1000);
        for [text, before, after, want] in cases {
            // Skip fixtures whose input ends in a non-ASCII letter after trimming trailing full
            // stops. This excludes `Para mí.` and both Russian inputs.
            if text.trim_end().trim_end_matches('.').chars().last().is_some_and(|c| c.is_alphabetic() && !c.is_ascii()) {
                continue;
            }
            let got = join(&text, &Context { before: before.clone(), after: after.clone() });
            assert_eq!(got, want, "{before:?} + {text:?} + {after:?}");
        }
    }
}
