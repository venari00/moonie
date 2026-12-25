use std::{sync::OnceLock, time::{Instant, SystemTime, UNIX_EPOCH}};
use windows::{Win32::System::Com::CoTaskMemFree, core::PWSTR};

pub fn now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}
/// Monotonic milliseconds for measuring elapsed time.
pub fn ticks() -> f64 {
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
}
/// Copies and frees a string that COM allocated for the caller.
pub fn take_pwstr(raw: PWSTR) -> String {
    if raw.is_null() {
        return String::new();
    }
    // SAFETY: WebView2 and the shell hand out one NUL-terminated allocation.
    unsafe {
        let text = raw.to_string().unwrap_or_default();
        CoTaskMemFree(Some(raw.0.cast()));
        text
    }
}
pub fn fnv(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf29ce484222325, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x100000001b3))
}
/// Truncate by Unicode scalar value, not by byte.
pub fn clip(text: &str, limit: usize) -> String {
    text.chars().take(limit).collect()
}
pub fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}
