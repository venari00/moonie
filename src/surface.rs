//! Mouse input passes through the transparent topmost window except over the companion and its
//! controls. Settings and the player can take keyboard focus.
//! WebView2 draws into a DirectComposition visual without a host backing store. The host forwards
//! mouse events to the page.
use crate::{app, geometry::Rect, tray, util::fnv, web};
use serde_json::Value;
use std::{cell::{Cell, RefCell}, time::{Duration, Instant}};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Win32::{
        Foundation::*,
        Graphics::{
            DirectComposition::*,
            Gdi::ScreenToClient,
        },
        System::LibraryLoader::GetModuleHandleW,
        UI::{
            Input::{KeyboardAndMouse::*, *},
            WindowsAndMessaging::*,
        },
    },
    core::{Error, Interface, PCWSTR, Result, w},
};

const CLASS: PCWSTR = w!("MoonieDock");
const FOLLOW: usize = 1;
const WM_MOUSELEAVE: u32 = 0x02A3;
const AGAIN: u32 = WM_APP + 2;
thread_local! { static TASKBAR: u32 = unsafe { RegisterWindowMessageW(w!("TaskbarCreated")) }; }

/// Ask the running instance for this settings folder to open its settings.
pub fn call_other(home: &std::path::Path) {
    unsafe {
        let mut found = HWND::default();
        while let Ok(next) = FindWindowExW(None, Some(found), CLASS, None) {
            if GetPropW(next, w!("Home")).0 as usize as u32 == mark(home) {
                let mut process = 0;
                GetWindowThreadProcessId(next, Some(&mut process));
                let _ = AllowSetForegroundWindow(process);
                let _ = PostMessageW(Some(next), AGAIN, WPARAM(0), LPARAM(0));
                return;
            }
            found = next;
        }
    }
}
fn mark(home: &std::path::Path) -> u32 {
    fnv(home.to_string_lossy().to_lowercase().as_bytes()) as u32 | 1
}

pub struct Surface {
    pub hwnd: HWND,
    _device: IDCompositionDevice,
    _target: IDCompositionTarget,
    _root: IDCompositionVisual,
    controller: ICoreWebView2Controller3,
    view: ICoreWebView2,
    bounds: Cell<Rect>,
    scale: Cell<f64>,
    /// Previously focused window, restored when the dock releases the keyboard.
    before: Cell<HWND>,
}

/// Keep pointer state outside `App`: Windows can deliver mouse messages while the UI thread is
/// moving this window.
#[derive(Default)]
struct Pointer {
    composition: Option<ICoreWebView2CompositionController>,
    /// The page reported a control under the cursor.
    solid: bool,
    typing: bool,
    inside: bool,
    tracking: bool,
    last: POINT,
    still: u32,
    following: bool,
    posted: POINT,
    /// Move the native window during a drag without waiting for the page.
    carried: bool,
    dragged: Option<Instant>,
    told: Option<Instant>,
    shown: Option<Instant>,
}
thread_local! { static POINTER: RefCell<Pointer> = RefCell::default(); }

impl Surface {
    pub fn create() -> Result<Self> {
        unsafe {
            let module = GetModuleHandleW(None)?;
            let class = WNDCLASSEXW {
                cbSize: size_of::<WNDCLASSEXW>() as u32,
                lpfnWndProc: Some(procedure),
                hInstance: module.into(),
                lpszClassName: CLASS,
                ..Default::default()
            };
            RegisterClassExW(&class);
            let hwnd = CreateWindowExW(
                WS_EX_NOREDIRECTIONBITMAP | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST
                    | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                CLASS, w!("Moonie"), WS_POPUP, 0, 0, 1, 1, None, None, Some(module.into()), None,
            )?;
            SetLayeredWindowAttributes(hwnd, COLORREF(0), if hidden() { 0 } else { 255 }, LWA_ALPHA)?;
            SetPropW(hwnd, w!("Home"), Some(HANDLE(mark(&crate::store::folder()) as usize as _)))?;
            let device: IDCompositionDevice = DCompositionCreateDevice2(None)?;
            let target = device.CreateTargetForHwnd(hwnd, true)?;
            let root = device.CreateVisual()?;
            target.SetRoot(&root)?;

            let env: ICoreWebView2Environment3 = web::environment()?.cast()?;
            let (tx, rx) = std::sync::mpsc::channel();
            CreateCoreWebView2CompositionControllerCompletedHandler::wait_for_async_operation(
                Box::new(move |handler| {
                    env.CreateCoreWebView2CompositionController(hwnd, &handler)
                        .map_err(webview2_com::Error::WindowsError)
                }),
                Box::new(move |code, value| {
                    code?;
                    let _ = tx.send(value);
                    Ok(())
                }),
            )
            .map_err(web::plain)?;
            let composition = rx.recv().ok().flatten().ok_or_else(|| Error::from(E_FAIL))?;
            composition.SetRootVisualTarget(&root)?;
            device.Commit()?;
            let controller: ICoreWebView2Controller3 = composition.cast()?;
            controller.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: 0, R: 0, G: 0, B: 0 })?;
            controller.SetShouldDetectMonitorScaleChanges(false)?;
            controller.SetBoundsMode(COREWEBVIEW2_BOUNDS_MODE_USE_RAW_PIXELS)?;
            let mut token = 0;
            composition.add_CursorChanged(
                &CursorChangedEventHandler::create(Box::new(move |sender, _| {
                    if let Some(sender) = sender {
                        let mut cursor = HCURSOR::default();
                        sender.Cursor(&mut cursor)?;
                        if POINTER.with_borrow(|p| p.solid) {
                            SetCursor(Some(cursor));
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            let view = controller.CoreWebView2()?;
            POINTER.with_borrow_mut(|p| p.composition = Some(composition));
            let surface = Self {
                hwnd, _device: device, _target: target, _root: root, controller, view,
                bounds: Cell::new(Rect::default()), scale: Cell::new(0.0), before: Cell::default(),
            };
            web::prepare(&surface.view, "dock.html")?;
            listen(hwnd, true);
            Ok(surface)
        }
    }

    pub fn reload(&self) {
        let _ = unsafe { self.view.Reload() };
    }
    pub fn send(&self, event: &str, data: Value) {
        web::send(&self.view, &serde_json::json!({"event": event, "data": data}));
    }
    pub fn reply(&self, id: u64, data: Value) {
        web::send(&self.view, &serde_json::json!({"reply": id, "data": data}));
    }

    /// Bounds are physical pixels. `scale` is the destination monitor's DPI scale.
    pub fn place(&self, bounds: Rect, scale: f64) {
        unsafe {
            let old = self.bounds.replace(bounds);
            if scale != self.scale.replace(scale) {
                let _ = self.controller.SetRasterizationScale(scale);
            }
            if old == bounds {
                return;
            }
            let _ = SetWindowPos(
                self.hwnd, None, bounds.x, bounds.y, bounds.width, bounds.height,
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOOWNERZORDER,
            );
            if (old.width, old.height) != (bounds.width, bounds.height) {
                let _ = self.controller.SetBounds(RECT { left: 0, top: 0, right: bounds.width, bottom: bounds.height });
            }
            // Throttle page position notifications during a drag; the native window still moves
            // on every update.
            let tell = POINTER.with_borrow_mut(|p| !p.carried || due(&mut p.told, 33));
            if tell {
                let _ = self.controller.NotifyParentWindowPositionChanged();
            }
        }
    }
    pub fn show(&self, visible: bool) {
        unsafe {
            if visible != IsWindowVisible(self.hwnd).as_bool() {
                let _ = self.controller.SetIsVisible(visible);
                let _ = ShowWindow(self.hwnd, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
            }
            if visible {
                self.raise();
            }
        }
    }
    pub fn raise(&self) {
        let _ = unsafe {
            SetWindowPos(self.hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER)
        };
    }
    pub fn carry(&self, on: bool) {
        if POINTER.with_borrow_mut(|p| std::mem::replace(&mut p.carried, on)) && !on {
            let _ = unsafe { self.controller.NotifyParentWindowPositionChanged() };
        }
    }
    /// Whether mouse input stops at this window or falls through it.
    pub fn solid(&self, solid: bool) {
        let untrack = POINTER.with_borrow_mut(|p| {
            if std::mem::replace(&mut p.solid, solid) == solid {
                return None;
            }
            if !solid {
                p.inside = false;
            }
            Some(!solid && std::mem::replace(&mut p.tracking, false))
        });
        let Some(untrack) = untrack else { return };
        unsafe {
            if untrack && !hidden() {
                let mut track = TRACKMOUSEEVENT {
                    cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_CANCEL | TME_LEAVE,
                    hwndTrack: self.hwnd,
                    dwHoverTime: 0,
                };
                let _ = TrackMouseEvent(&mut track);
            }
            if hidden() {
                let _ = SetPropW(self.hwnd, w!("Solid"), solid.then_some(HANDLE(1 as _)));
                return if !solid { follow(self.hwnd) };
            }
            let style = GetWindowLongPtrW(self.hwnd, GWL_EXSTYLE);
            let through = WS_EX_TRANSPARENT.0 as isize;
            SetWindowLongPtrW(self.hwnd, GWL_EXSTYLE, if solid { style & !through } else { style | through });
        }
        if !solid {
            follow(self.hwnd);
        }
    }
    /// Convert a page point to physical screen coordinates.
    pub fn physical(&self, x: f64, y: f64) -> POINT {
        let (bounds, scale) = (self.bounds.get(), self.scale.get());
        POINT { x: bounds.x + (x * scale).round() as i32, y: bounds.y + (y * scale).round() as i32 }
    }
    /// When the dock has focus, return the window that held it previously.
    pub fn front(&self) -> HWND {
        let front = unsafe { GetForegroundWindow() };
        if front == self.hwnd { self.before.get() } else { front }
    }
    pub fn typing(&self) -> bool {
        POINTER.with_borrow(|p| p.typing)
    }
    /// Settings can take focus when opened; the player takes it on click. The idle companion
    /// stays inactive.
    pub fn activate(&self, on: bool) {
        POINTER.with_borrow_mut(|p| p.typing = on);
        unsafe {
            let style = GetWindowLongPtrW(self.hwnd, GWL_EXSTYLE);
            let never = WS_EX_NOACTIVATE.0 as isize;
            SetWindowLongPtrW(self.hwnd, GWL_EXSTYLE, if on { style & !never } else { style | never });
            if on {
                self.before.set(self.front());
                // A background test must not steal keyboard focus.
                if cfg!(debug_assertions) && std::env::var_os("MOONIE_BACKGROUND").is_some() {
                    return;
                }
                let _ = SetForegroundWindow(self.hwnd);
                self.focus();
            } else if GetForegroundWindow() == self.hwnd {
                let _ = SetForegroundWindow(self.before.get());
            }
        }
    }
    pub fn focus(&self) {
        let _ = unsafe { self.controller.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC) };
    }
}
impl Drop for Surface {
    fn drop(&mut self) {
        POINTER.with_borrow_mut(|p| p.composition = None);
        unsafe {
            listen(self.hwnd, false);
            let _ = self.controller.Close();
            let _ = DestroyWindow(self.hwnd);
        }
    }
}

fn due(last: &mut Option<Instant>, wait: u64) -> bool {
    let now = last.is_none_or(|at| at.elapsed() >= Duration::from_millis(wait));
    if now {
        *last = Some(Instant::now());
    }
    now
}
/// Hidden tests use posted coordinates rather than the system cursor.
pub fn cursor() -> POINT {
    let mut point = POINT::default();
    if hidden() {
        return POINTER.with_borrow(|p| p.posted);
    }
    let _ = unsafe { GetCursorPos(&mut point) };
    point
}
/// Hidden debug instances must not intercept clicks.
pub fn hidden() -> bool {
    cfg!(debug_assertions) && std::env::var("MOONIE_BACKGROUND").is_ok_and(|v| v == "hidden")
}

/// Use raw input to detect movement from rest, then sample on a timer. A mouse reporting 8,000
/// events per second does not need 8,000 hit tests.
unsafe fn listen(hwnd: HWND, on: bool) {
    let device = RAWINPUTDEVICE {
        usUsagePage: 1, usUsage: 2,
        dwFlags: if on { RIDEV_INPUTSINK } else { RIDEV_REMOVE },
        hwndTarget: if on { hwnd } else { HWND::default() },
    };
    let _ = unsafe { RegisterRawInputDevices(&[device], size_of::<RAWINPUTDEVICE>() as u32) };
}
fn within(hwnd: HWND, point: POINT) -> bool {
    let mut area = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut area) }.is_ok()
        && point.x >= area.left && point.x < area.right && point.y >= area.top && point.y < area.bottom
}
fn follow(hwnd: HWND) {
    let start = POINTER.with_borrow_mut(|p| {
        p.still = 0;
        let fresh = !std::mem::replace(&mut p.following, true);
        if fresh && !p.solid {
            p.inside = false;
        }
        fresh
    });
    if start {
        unsafe {
            listen(hwnd, false);
            SetTimer(Some(hwnd), FOLLOW, 16, None);
        }
    }
}
fn step(hwnd: HWND) {
    let point = cursor();
    let mut area = RECT::default();
    let _ = unsafe { GetWindowRect(hwnd, &mut area) };
    let inside = point.x >= area.left && point.x < area.right && point.y >= area.top && point.y < area.bottom;
    let (rest, send) = POINTER.with_borrow_mut(|p| {
        let moved = point != p.last;
        p.last = point;
        p.still = if moved { 0 } else { p.still + 1 };
        // A non-click-through window already receives mouse messages from Windows.
        let send = if p.solid { None } else if inside && (moved || !p.inside) { Some(true) } else if !inside && p.inside { Some(false) } else { None };
        if !p.solid {
            p.inside = inside;
        }
        let rest = p.still > 12;
        if rest {
            p.following = false;
        }
        (rest, send)
    });
    match send {
        Some(true) => mouse(COREWEBVIEW2_MOUSE_EVENT_KIND_MOVE, 0, 0, POINT { x: point.x - area.left, y: point.y - area.top }),
        Some(false) => mouse(COREWEBVIEW2_MOUSE_EVENT_KIND_LEAVE, 0, 0, POINT::default()),
        None => {}
    }
    if rest {
        unsafe {
            let _ = KillTimer(Some(hwnd), FOLLOW);
            listen(hwnd, true);
        }
    }
}
fn mouse(kind: COREWEBVIEW2_MOUSE_EVENT_KIND, keys: usize, data: u32, point: POINT) {
    let target = POINTER.with_borrow(|p| p.composition.clone());
    if let Some(target) = target {
        let keys = COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS((keys & 0x7F) as i32);
        let _ = unsafe { target.SendMouseInput(kind, keys, data, point) };
    }
}

unsafe extern "system" fn procedure(hwnd: HWND, message: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    unsafe {
        match message {
            WM_INPUT => {
                follow(hwnd);
                return DefWindowProcW(hwnd, message, wp, lp);
            }
            WM_TIMER if wp.0 == FOLLOW => step(hwnd),
            WM_TIMER => {
                let _ = KillTimer(Some(hwnd), wp.0);
                app::post(app::Event::Timer(wp.0));
            }
            WM_HOTKEY => app::post(app::Event::Hotkey(wp.0 as i32)),
            WM_MOUSEACTIVATE => {
                let typing = POINTER.with_borrow(|p| p.typing);
                return LRESULT(if typing { MA_ACTIVATE } else { MA_NOACTIVATE } as isize);
            }
            WM_SETFOCUS => {
                let target = POINTER.with_borrow(|p| p.composition.clone().filter(|_| p.typing));
                if let Some(controller) = target.and_then(|t| t.cast::<ICoreWebView2Controller>().ok()) {
                    let _ = controller.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                }
            }
            tray::MESSAGE => tray::clicked(lp.0 as u32 & 0xFFFF),
            AGAIN => app::post(app::Event::Again),
            WM_DISPLAYCHANGE => app::post(app::Event::Displays),
            WM_SETTINGCHANGE if wp.0 == SPI_SETWORKAREA.0 as usize => app::post(app::Event::Displays),
            WM_POWERBROADCAST => {
                app::post(app::Event::State);
                return LRESULT(1);
            }
            WM_MOUSEMOVE | WM_LBUTTONDOWN | WM_LBUTTONUP | WM_RBUTTONDOWN | WM_RBUTTONUP | WM_MBUTTONDOWN
            | WM_MBUTTONUP | WM_MOUSEWHEEL => {
                let mut point = POINT { x: i32::from(lp.0 as u16 as i16), y: i32::from((lp.0 >> 16) as u16 as i16) };
                let mut data = 0;
                if message == WM_MOUSEWHEEL {
                    let _ = ScreenToClient(hwnd, &mut point);
                    data = i32::from((wp.0 >> 16) as u16 as i16) as u32;
                }
                if hidden() {
                    let mut at = point;
                    let _ = windows::Win32::Graphics::Gdi::ClientToScreen(hwnd, &mut at);
                    let place = |name| GetPropW(hwnd, name).0 as usize as i32 - 100_000;
                    if !GetPropW(hwnd, w!("PlaceX")).is_invalid() {
                        at = POINT { x: place(w!("PlaceX")), y: place(w!("PlaceY")) };
                        let mut area = RECT::default();
                        let _ = GetWindowRect(hwnd, &mut area);
                        point = POINT { x: at.x - area.left, y: at.y - area.top };
                    }
                    POINTER.with_borrow_mut(|p| p.posted = at);
                }
                if message == WM_MOUSEMOVE && POINTER.with_borrow(|p| p.carried) {
                    if POINTER.with_borrow_mut(|p| due(&mut p.dragged, 4)) {
                        app::post(app::Event::Drag);
                    }
                    if !POINTER.with_borrow_mut(|p| due(&mut p.shown, 15)) {
                        return LRESULT(0);
                    }
                }
                let first = !hidden() && POINTER.with_borrow_mut(|p| {
                    p.inside = true;
                    !std::mem::replace(&mut p.tracking, true)
                });
                if first {
                    let mut track = TRACKMOUSEEVENT { cbSize: size_of::<TRACKMOUSEEVENT>() as u32, dwFlags: TME_LEAVE, hwndTrack: hwnd, dwHoverTime: 0 };
                    let _ = TrackMouseEvent(&mut track);
                }
                match message {
                    WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN => { SetCapture(hwnd); }
                    WM_LBUTTONUP | WM_RBUTTONUP | WM_MBUTTONUP if wp.0 & 0x13 == 0 => { let _ = ReleaseCapture(); }
                    _ => {}
                }
                mouse(COREWEBVIEW2_MOUSE_EVENT_KIND(message as i32), wp.0 & 0xFFFF, data, point);
            }
            WM_MOUSELEAVE => {
                let point = cursor();
                let inside = within(hwnd, point);
                let solid = POINTER.with_borrow_mut(|p| { p.tracking = false; p.solid });
                let stale = if solid {
                    if hidden() { inside } else { WindowFromPoint(point) == hwnd }
                } else {
                    inside
                };
                if stale {
                    if solid {
                        POINTER.with_borrow_mut(|p| { p.inside = true; p.tracking = true; });
                        if !hidden() {
                            let mut track = TRACKMOUSEEVENT { cbSize: size_of::<TRACKMOUSEEVENT>() as u32, dwFlags: TME_LEAVE, hwndTrack: hwnd, dwHoverTime: 0 };
                            let _ = TrackMouseEvent(&mut track);
                        }
                    }
                } else {
                    POINTER.with_borrow_mut(|p| p.inside = false);
                    mouse(COREWEBVIEW2_MOUSE_EVENT_KIND_LEAVE, 0, 0, POINT::default());
                }
            }
            WM_SETCURSOR => {
                let target = POINTER.with_borrow(|p| p.composition.clone());
                let mut cursor = HCURSOR::default();
                if let Some(target) = target && target.Cursor(&mut cursor).is_ok() {
                    SetCursor(Some(cursor));
                    return LRESULT(1);
                }
                return DefWindowProcW(hwnd, message, wp, lp);
            }
            // Ignore Windows' proposed DPI bounds. Dock placement supplies the new bounds.
            WM_DPICHANGED => {}
            WM_CLOSE => {}
            message if message == TASKBAR.with(|t| *t) => app::post(app::Event::Tray(tray::Click::Lost)),
            _ => return DefWindowProcW(hwnd, message, wp, lp),
        }
        LRESULT(0)
    }
}
