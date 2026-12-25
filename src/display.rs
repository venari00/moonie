//! Placement uses logical pixels relative to each monitor's work area. Convert to physical
//! coordinates only at the Windows boundary.
use crate::geometry::{Area, Point, Rect, Seam, rail};
use windows::{
    Win32::{
        Foundation::*,
        Graphics::Gdi::*,
        UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI},
    },
    core::{BOOL, PCWSTR},
};

#[derive(Clone, Debug, PartialEq)]
pub struct Display {
    /// The monitor's own hardware path, or the adapter's name.
    pub id: String,
    pub primary: bool,
    pub bounds: Rect,
    pub work: Rect,
    pub scale: f64,
}
fn rect(r: RECT) -> Rect {
    Rect { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top }
}
fn text(raw: &[u16]) -> String {
    String::from_utf16_lossy(raw.split(|c| *c == 0).next().unwrap_or(&[]))
}
impl Display {
    /// Logical pixels from the top-left corner of the work area.
    pub fn area(&self) -> Area {
        Area { x: 0.0, y: 0.0, width: f64::from(self.work.width) / self.scale, height: f64::from(self.work.height) / self.scale }
    }
    pub fn local(&self, x: i32, y: i32) -> Point {
        Point { x: f64::from(x - self.work.x) / self.scale, y: f64::from(y - self.work.y) / self.scale }
    }
    /// Round size separately from position so a drag cannot resize the page by one pixel.
    pub fn physical(&self, area: Area) -> Rect {
        let edge = |v: f64| (v * self.scale).round() as i32;
        Rect { x: self.work.x + edge(area.x), y: self.work.y + edge(area.y), width: edge(area.width), height: edge(area.height) }
    }
}

pub fn all() -> Vec<Display> {
    unsafe extern "system" fn each(monitor: HMONITOR, _: HDC, _: *mut RECT, to: LPARAM) -> BOOL {
        unsafe {
            let all = &mut *(to.0 as *mut Vec<Display>);
            let mut info = MONITORINFOEXW::default();
            info.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
            if GetMonitorInfoW(monitor, (&raw mut info).cast()).as_bool() {
                let (mut x, mut y) = (96, 96);
                let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut x, &mut y);
                let mut device = DISPLAY_DEVICEW { cb: size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
                // Flag 1 requests the monitor's device-interface name rather than its adapter
                // name.
                let named = EnumDisplayDevicesW(PCWSTR(info.szDevice.as_ptr()), 0, &mut device, 1).as_bool();
                let id = if named { text(&device.DeviceID) } else { String::new() };
                all.push(Display {
                    id: if id.is_empty() { text(&info.szDevice) } else { id },
                    primary: info.monitorInfo.dwFlags & 1 != 0,
                    bounds: rect(info.monitorInfo.rcMonitor),
                    work: rect(info.monitorInfo.rcWork),
                    scale: f64::from(x) / 96.0,
                });
            }
        }
        true.into()
    }
    let mut all: Vec<Display> = Vec::new();
    let _ = unsafe { EnumDisplayMonitors(None, None, Some(each), LPARAM(&raw mut all as isize)) };
    all
}
pub fn nearest(all: &[Display], x: i32, y: i32) -> usize {
    let away = |d: &Display| {
        let b = d.bounds;
        let dx = i64::from((b.x - x).max(x - (b.x + b.width - 1)).max(0));
        let dy = i64::from((b.y - y).max(y - (b.y + b.height - 1)).max(0));
        dx * dx + dy * dy
    };
    (0..all.len()).min_by_key(|i| away(&all[*i])).unwrap_or(0)
}
pub fn primary(all: &[Display]) -> usize {
    all.iter().position(|d| d.primary).unwrap_or(0)
}
/// Shared work-area edges at the anchor's height.
pub fn seam(all: &[Display], on: usize, y: f64) -> Seam {
    let here = &all[on];
    let at = |offset: f64| here.work.y + ((y + offset) * here.scale).round() as i32;
    let mut seam = Seam::default();
    for (i, other) in all.iter().enumerate() {
        let b = other.work;
        if i == on || at(-98.0) < b.y || at(0.0) > b.y + b.height {
            continue;
        }
        if b.x + b.width == here.work.x {
            seam.left = Some(rail(other.area()).width);
        }
        if b.x == here.work.x + here.work.width {
            seam.right = true;
        }
    }
    seam
}

#[cfg(test)]
mod tests {
    use super::*;
    fn display(x: i32, width: i32, height: i32, scale: f64) -> Display {
        Display {
            id: x.to_string(), primary: x == 0, scale,
            bounds: Rect { x, y: 0, width, height },
            work: Rect { x, y: 0, width, height: height - (48.0 * scale) as i32 },
        }
    }
    #[test]
    fn two_scales_side_by_side() {
        let all = [display(0, 2560, 1440, 1.0), display(2560, 2560, 1600, 1.5)];
        assert_eq!(nearest(&all, 2559, 20), 0);
        assert_eq!(nearest(&all, 2560, 20), 1);
        assert_eq!(nearest(&all, 9000, -50), 1);
        let p = all[1].local(2560 + 150, 300);
        assert_eq!((p.x, p.y), (100.0, 200.0));
        assert_eq!(all[1].physical(Area { x: 100.0, y: 200.0, width: 11.0, height: 21.0 }), Rect { x: 2710, y: 300, width: 17, height: 32 });
        assert_eq!(all[1].physical(Area { x: 101.0, y: 201.0, width: 11.0, height: 21.0 }).width, 17);
        let left = seam(&all, 1, 500.0);
        assert!(left.left.is_some() && !left.right);
        let right = seam(&all, 0, 500.0);
        assert!(right.left.is_none() && right.right);
    }
}
