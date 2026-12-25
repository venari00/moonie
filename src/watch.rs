//! Tracks full-screen windows on the dock's monitor, power state and time since the last input.
use crate::app::{self, Event};
use std::cell::{Cell, RefCell};
use windows::{
    Win32::{
        Foundation::*,
        Graphics::{Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute}, Gdi::*},
        System::{Power::*, SystemInformation::GetTickCount, Threading::GetCurrentThreadId},
        UI::{Accessibility::*, Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO}, WindowsAndMessaging::*},
    },
    core::BOOL,
};

// Watch the foreground window and its bounds to detect full-screen mode.
struct Cover {
    dock: HWND,
    focus: HWINEVENTHOOK,
    location: HWINEVENTHOOK,
    covered: bool,
}
thread_local! {
    static COVER: RefCell<Option<Cover>> = const { RefCell::new(None) };
    /// Use the anchor's monitor even when the dock window spans displays.
    static SPOT: Cell<POINT> = const { Cell::new(POINT { x: 0, y: 0 }) };
}
pub fn at(spot: POINT) {
    SPOT.set(spot);
}

fn covers(dock: HWND, front: HWND) -> bool {
    unsafe {
        if front.is_invalid() || dock == front || !IsWindowVisible(front).as_bool() || IsIconic(front).as_bool()
            || front == GetDesktopWindow() || front == GetShellWindow()
        {
            return false;
        }
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let mut client = RECT::default();
        if !GetMonitorInfoW(MonitorFromPoint(SPOT.get(), MONITOR_DEFAULTTONEAREST), &mut info).as_bool() || GetClientRect(front, &mut client).is_err() {
            return false;
        }
        let (mut top, mut bottom) = (POINT { x: client.left, y: client.top }, POINT { x: client.right, y: client.bottom });
        if !ClientToScreen(front, &mut top).as_bool() || !ClientToScreen(front, &mut bottom).as_bool() {
            return false;
        }
        let monitor = info.rcMonitor;
        // Exclude the desktop: its window also fills the screen.
        let mut class = [0u16; 32];
        let n = GetClassNameW(front, &mut class);
        let class = String::from_utf16_lossy(&class[..n.max(0) as usize]);
        class != "WorkerW" && class != "Progman"
            && top.x <= monitor.left + 1 && top.y <= monitor.top + 1 && bottom.x >= monitor.right - 1 && bottom.y >= monitor.bottom - 1
    }
}
unsafe extern "system" fn event(hook: HWINEVENTHOOK, kind: u32, window: HWND, object: i32, child: i32, _: u32, _: u32) {
    let concerns = COVER.with_borrow(|c| c.as_ref().map(|c| (hook == c.focus && kind == EVENT_SYSTEM_FOREGROUND, hook == c.location)));
    match concerns {
        Some((true, _)) => {
            follow();
            app::post(Event::Foreground);
        }
        Some((_, true)) if object == OBJID_WINDOW.0 && child == 0 && window == unsafe { GetForegroundWindow() } => {}
        _ => return,
    }
    refresh();
}
fn follow() {
    unsafe {
        let front = GetForegroundWindow();
        COVER.with_borrow_mut(|c| {
            let Some(c) = c else { return };
            if !c.location.is_invalid() {
                let _ = UnhookWinEvent(c.location);
                c.location = HWINEVENTHOOK::default();
            }
            let thread = GetWindowThreadProcessId(front, None);
            if front != c.dock && thread != 0 && thread != GetCurrentThreadId() {
                c.location = SetWinEventHook(EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_LOCATIONCHANGE, None, Some(event), 0, thread, WINEVENT_OUTOFCONTEXT);
            }
        });
    }
}
/// Recheck after moving the dock to another monitor.
pub fn refresh() {
    let front = unsafe { GetForegroundWindow() };
    let changed = COVER.with_borrow_mut(|c| c.as_mut().is_some_and(|c| {
        let now = covers(c.dock, front);
        std::mem::replace(&mut c.covered, now) != now
    }));
    if changed {
        app::post(Event::State);
    }
}
pub fn start(dock: HWND) {
    unsafe {
        let focus = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(event), 0, 0, WINEVENT_OUTOFCONTEXT);
        COVER.set(Some(Cover { dock, focus, location: HWINEVENTHOOK::default(), covered: false }));
    }
    follow();
    refresh();
}
pub fn covered() -> bool {
    COVER.with_borrow(|c| c.as_ref().is_some_and(|c| c.covered))
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Power {
    pub saver: bool,
    pub drowsy: f64,
    pub plugged: bool,
}
pub fn power() -> Power {
    let mut s = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut s) }.is_err() {
        return Power { plugged: true, ..Default::default() };
    }
    let battery = s.ACLineStatus == 0;
    let percent = f64::from(s.BatteryLifePercent);
    Power {
        saver: s.SystemStatusFlag == 1,
        drowsy: if battery && percent <= 100.0 { ((28.0 - percent) / 23.0).clamp(0.0, 1.0) } else { 0.0 },
        plugged: !battery,
    }
}

// The nest appears after 15 to 23 minutes of idle time, using one deadline.
pub fn idle_seconds() -> f64 {
    let mut last = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        if !GetLastInputInfo(&mut last).as_bool() {
            return 0.0;
        }
        f64::from(GetTickCount().wrapping_sub(last.dwTime)) / 1000.0
    }
}
#[derive(Default)]
pub struct Nest {
    eligible: bool,
    limit: f64,
    tiles: Option<String>,
    due: Cell<Option<u32>>,
}
impl Nest {
    /// Return the current nest pattern. The timer draws on `random` in [0, 1).
    pub fn set(&mut self, active: bool, random: f64) -> Option<String> {
        if active != self.eligible {
            self.eligible = active;
            self.tiles = None;
            let wait = if active { self.arm(random) } else { 0 };
            self.due.set(Some(wait));
        }
        self.tiles.clone()
    }
    fn arm(&mut self, random: f64) -> u32 {
        self.limit = 900.0 + (480.0 * random).floor();
        (self.limit * 1000.0) as u32
    }
    /// Milliseconds before the next check. `Some(0)` cancels the timer; `None` leaves it
    /// unchanged.
    pub fn timer(&self) -> Option<u32> {
        self.due.take()
    }
    /// Check idle time against the deadline and report whether the nest changed.
    pub fn check(&mut self, idle: f64, random: f64, pattern: impl FnOnce() -> String) -> bool {
        if !self.eligible {
            self.due.set(Some(0));
            return false;
        }
        if idle < self.limit {
            let up = self.tiles.take().is_some();
            let wait = if up { self.arm(random) } else { ((self.limit - idle).max(1.0) * 1000.0) as u32 };
            self.due.set(Some(wait));
            return up;
        }
        self.due.set(Some(770));
        if self.tiles.is_none() {
            self.tiles = Some(pattern());
            return true;
        }
        false
    }
}
/// Build a nest pattern from window aspect ratios and horizontal positions on this monitor. Do
/// not store titles, images or app names.
pub fn panes(area: crate::geometry::Rect) -> String {
    struct Look(crate::geometry::Rect, String);
    unsafe extern "system" fn each(hwnd: HWND, to: LPARAM) -> BOOL {
        unsafe {
            let look = &mut *(to.0 as *mut Look);
            let mut r = RECT::default();
            let mut cloaked = 0u32;
            let style = WINDOW_EX_STYLE(GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32);
            if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() || style.contains(WS_EX_TOOLWINDOW)
                || GetWindowTextLengthW(hwnd) == 0 || GetWindowRect(hwnd, &mut r).is_err()
                || DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&raw mut cloaked).cast(), 4).is_ok() && cloaked != 0
            {
                return true.into();
            }
            let (w, h) = (f64::from(r.right - r.left), f64::from(r.bottom - r.top));
            let u = (f64::from(r.left) + w / 2.0 - f64::from(look.0.x)) / f64::from(look.0.width);
            let v = (f64::from(r.top) + h / 2.0 - f64::from(look.0.y)) / f64::from(look.0.height);
            if w >= 180.0 && h >= 115.0 && (0.0..=1.0).contains(&u) && (0.0..=1.0).contains(&v) {
                look.1.push(if u < 0.4 { 'l' } else if u > 0.6 { 'r' } else { 'c' });
                look.1.push(if w > 1.32 * h { 'w' } else if h > 1.15 * w { 't' } else { 's' });
            }
            (look.1.len() < 10).into()
        }
    }
    if area.width == 0 || area.height == 0 {
        return ".".into();
    }
    let mut look = Look(area, String::new());
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&raw mut look as isize)) };
    if look.1.is_empty() { ".".into() } else { look.1 }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nest_waits_for_a_quiet_owner() {
        let mut nest = Nest::default();
        assert_eq!(nest.set(true, 0.5), None);
        assert_eq!(nest.timer(), Some(1_140_000));
        assert!(!nest.check(100.0, 0.5, || unreachable!()));
        assert_eq!(nest.timer(), Some(1_040_000));
        assert!(nest.check(1140.0, 0.5, || "lw".into()));
        assert_eq!((nest.timer(), nest.set(true, 0.0)), (Some(770), Some("lw".into())));
        assert!(!nest.check(1141.0, 0.5, || unreachable!()));
        assert!(nest.check(0.0, 0.0, || unreachable!()), "she gets up when the owner returns");
        assert_eq!((nest.timer(), nest.set(true, 0.0)), (Some(900_000), None));
        nest.set(false, 0.0);
        assert_eq!(nest.timer(), Some(0));
    }
}
