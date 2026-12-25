//! The lyrics card uses LRCLIB. Site icons come from DuckDuckGo; opt-in genre matching uses
//! Apple's search API.
//! Cloud dictation uses separate connections in `dictation::socket`.
use crate::{store, util::fnv};
use std::{ffi::c_void, fs, path::PathBuf, sync::Mutex, time::{Duration, Instant, SystemTime}};
use windows::{
    Win32::Networking::WinHttp::*,
    core::{HSTRING, PCWSTR, Result, w},
};

const LIMIT: usize = 2 * 1024 * 1024;

struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        let _ = unsafe { WinHttpCloseHandle(self.0) };
    }
}
fn open(raw: *mut c_void) -> Result<Handle> {
    if raw.is_null() { Err(windows::core::Error::from_thread()) } else { Ok(Handle(raw)) }
}
/// Serialize LRCLIB requests. The cooldown applies across tracks and survives renderer reloads.
#[derive(Default)]
struct LyricsGate {
    until: Option<Instant>,
    next: Option<Instant>,
}
impl LyricsGate {
    fn remaining(&self, now: Instant) -> Option<u64> {
        self.until.filter(|until| *until > now)
            .map(|until| (until.duration_since(now).as_millis() as u64).saturating_add(1))
    }
    fn limited(&mut self, now: Instant, code: u32, retry: Option<u32>, jitter: u64) {
        let seconds = u64::from(retry.unwrap_or(if code == 429 { 60 } else { 5 }).max(1));
        // Add up to 25% jitter to the delay. Numeric Retry-After values take precedence over the
        // fallback.
        let delay = Duration::from_secs(seconds) + Duration::from_millis(jitter % (seconds * 250 + 1));
        self.until = Some(now + delay);
    }
}
static LYRICS: Mutex<LyricsGate> = Mutex::new(LyricsGate { until: None, next: None });

pub fn lyrics(path: &str) -> Option<(u32, String, Option<u64>)> {
    if !permitted(path, &["/api/get?", "/api/search?"]) {
        return None;
    }
    let mut gate = LYRICS.lock().ok()?;
    if let Some(ms) = gate.remaining(Instant::now()) {
        return Some((429, String::new(), Some(ms)));
    }
    if let Some(next) = gate.next {
        std::thread::sleep(next.saturating_duration_since(Instant::now()));
    }
    let reply = request(w!("lrclib.net"), path, LIMIT, true);
    let now = Instant::now();
    gate.next = Some(now + Duration::from_millis(300));
    let (status, body, retry) = reply.ok()?;
    if matches!(status, 429 | 503) {
        let jitter = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH)
            .map_or(0, |t| t.as_nanos() as u64);
        gate.limited(now, status, retry, jitter);
        return Some((status, String::new(), gate.remaining(now)));
    }
    Some((status, String::from_utf8_lossy(&body).into_owned(), None))
}
pub fn genre(path: &str) -> Option<(u32, String, Option<u64>)> {
    if !permitted(path, &["/search?media=music&"]) {
        return None;
    }
    request(w!("itunes.apple.com"), path, LIMIT, false).ok()
        .map(|(status, body, _)| (status, String::from_utf8_lossy(&body).into_owned(), None))
}
fn permitted(path: &str, allowed: &[&str]) -> bool {
    path.len() < 6000 && path.bytes().all(|b| (0x21..0x7f).contains(&b))
        && allowed.iter().any(|p| path.starts_with(p))
}
/// Fetch the site's icon, or return `None` on a cached miss.
pub fn logo(host: &str) -> Option<Vec<u8>> {
    let plain = host.contains('.') && host.len() < 254 && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
    if !plain {
        return None;
    }
    let name = format!("icons/{:016x}", fnv(host.as_bytes()));
    let file = store::folder().join(&name);
    let fresh = |days: u64| fs::metadata(&file).and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|e| e.as_secs() < days * 86400));
    if fresh(30) {
        // An empty file caches a missing icon for three days.
        let bytes = fs::read(&file).ok()?;
        if !bytes.is_empty() {
            return Some(bytes);
        }
        if fresh(3) {
            return None;
        }
    }
    let (status, bytes, _) = request(w!("icons.duckduckgo.com"), &format!("/ip3/{host}.ico"), 65536, false).ok()?;
    let found = status == 200 && !bytes.is_empty();
    if found || status == 404 {
        let _ = store::write(&name, if found { &bytes } else { &[] });
    }
    found.then_some(bytes)
}
fn request(host: PCWSTR, path: &str, limit: usize, lyrics: bool) -> Result<(u32, Vec<u8>, Option<u32>)> {
    unsafe {
        let agent = HSTRING::from(if lyrics {
            concat!("Moonie/", env!("CARGO_PKG_VERSION"), " (https://github.com/venari00/moonie)")
        } else {
            concat!("Moonie/", env!("CARGO_PKG_VERSION"))
        });
        let session = open(WinHttpOpen(&agent, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, PCWSTR::null(), PCWSTR::null(), 0))?;
        WinHttpSetTimeouts(session.0, 8000, 8000, 8000, 8000)?;
        let server = open(WinHttpConnect(session.0, host, INTERNET_DEFAULT_HTTPS_PORT, 0))?;
        let request = open(WinHttpOpenRequest(
            server.0, w!("GET"), &HSTRING::from(path), PCWSTR::null(), PCWSTR::null(), std::ptr::null(), WINHTTP_FLAG_SECURE,
        ))?;
        // No cookies, sign-in or redirects.
        let off = (WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_AUTHENTICATION | WINHTTP_DISABLE_REDIRECTS).to_ne_bytes();
        WinHttpSetOption(Some(request.0), WINHTTP_OPTION_DISABLE_FEATURE, Some(&off))?;
        // WinHTTP decompression flags for gzip and deflate.
        let unpack = 3u32.to_ne_bytes();
        let _ = WinHttpSetOption(Some(request.0), WINHTTP_OPTION_DECOMPRESSION, Some(&unpack));
        let headers: Vec<u16> = "Accept: application/json, image/*\r\n".encode_utf16().collect();
        WinHttpSendRequest(request.0, Some(&headers), None, 0, 0, 0)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut())?;
        let mut status = 0u32;
        let mut size = 4u32;
        WinHttpQueryHeaders(
            request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, PCWSTR::null(),
            Some((&raw mut status).cast()), &mut size, std::ptr::null_mut(),
        )?;
        // Read the cooldown before the body, which may not be JSON. Only numeric Retry-After
        // values are read; HTTP dates use the fallback.
        if lyrics && matches!(status, 429 | 503) {
            let mut seconds = 0u32;
            let mut size = 4u32;
            let retry = WinHttpQueryHeaders(
                request.0, WINHTTP_QUERY_RETRY_AFTER | WINHTTP_QUERY_FLAG_NUMBER, PCWSTR::null(),
                Some((&raw mut seconds).cast()), &mut size, std::ptr::null_mut(),
            ).ok().map(|_| seconds);
            return Ok((status, Vec::new(), retry));
        }
        let mut body = Vec::new();
        let mut part = vec![0u8; 65536];
        loop {
            let mut n = 0;
            WinHttpReadData(request.0, part.as_mut_ptr().cast(), part.len() as u32, &mut n)?;
            if n == 0 {
                break;
            }
            body.extend_from_slice(&part[..n as usize]);
            if body.len() > limit {
                return Err(windows::Win32::Foundation::E_OUTOFMEMORY.into());
            }
        }
        Ok((status, body, None))
    }
}

/// Lyrics and genres use separate disk caches keyed by hash. Evicted or expired entries can be
/// fetched again.
const KEEP: usize = 500;
fn file(kind: &str, key: &str) -> Option<PathBuf> {
    (key.len() == 40 && key.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
        .then(|| store::folder().join(kind).join(format!("{key}.json")))
}
pub fn cached(kind: &str, key: &str) -> Option<String> {
    let file = file(kind, key)?;
    (fs::metadata(&file).ok()?.len() <= 1 << 20).then(|| fs::read_to_string(&file).ok())?
}
pub fn keep(kind: &str, key: &str, text: &str) {
    let Some(file) = file(kind, key) else { return };
    if text.len() > 1 << 20 || store::write(&format!("{kind}/{key}.json"), text.as_bytes()).is_err() {
        return;
    }
    let Some(entries) = file.parent().and_then(|p| fs::read_dir(p).ok()) else { return };
    let mut all: Vec<(SystemTime, PathBuf)> =
        entries.flatten().filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    if all.len() > KEEP {
        all.sort();
        for (_, old) in all.drain(..KEEP / 5) {
            let _ = fs::remove_file(old);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_lyrics_cooldown_honors_server_delay() {
        let now = Instant::now();
        let mut gate = LyricsGate::default();
        assert_eq!(gate.remaining(now), None);
        gate.limited(now, 429, Some(10), 750);
        assert!(gate.remaining(now).unwrap() >= 10_000);
        assert!(gate.remaining(now + Duration::from_secs(9)).is_some());
        assert_eq!(gate.remaining(now + Duration::from_secs(13)), None);
        gate.limited(now, 503, Some(2), 0);
        assert!(gate.remaining(now + Duration::from_secs(1)).is_some());
        assert_eq!(gate.remaining(now + Duration::from_secs(2)), None);
        gate.limited(now, 429, None, 0);
        assert!(gate.remaining(now + Duration::from_secs(59)).is_some());
        assert_eq!(gate.remaining(now + Duration::from_secs(60)), None);
    }
    #[test]
    fn only_lrclib_lookups() {
        for path in ["/", "/api/publish?x=1", "https://example.com/api/get?", "/api/get?a=\r\nHost: x", "/api/get?a=é"] {
            assert!(lyrics(path).is_none(), "{path}");
        }
        assert!(genre("/lookup?id=1").is_none() && genre("/search?media=movie&term=x").is_none());
        assert!(file("lyrics", "../../x").is_none() && file("lyrics", &"a".repeat(40)).is_some());
    }
}
