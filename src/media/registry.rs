//! A newly playing source takes the dock unless another source is pinned. If a browser reuses its
//! session for a different page,
//! keep the pinned track visible without controls until it returns, the app exits, or the user
//! unpins it.
//! Keep the previous track visible briefly while the player supplies the next track's metadata.
use super::Source;

/// Grace period in milliseconds for a missing or untitled source.
const SILENT: f64 = 10_000.0;
/// Shorter grace period in milliseconds when the app reports a replacement.
const REPLACED: f64 = 1_500.0;

#[derive(Clone, Default)]
struct Gap {
    first: f64,
    since: f64,
    /// A new provisional title restarts its own timeout, not the overall gap.
    title: String,
}
#[derive(Default)]
pub struct Registry {
    sources: Vec<Source>,
    selected: String,
    pin: Option<Source>,
    /// Latest Windows session list before any temporary entries are retained.
    raw: Vec<Source>,
    gap: Option<Gap>,
    wait: u32,
}
impl Registry {
    /// Keep Windows' session order. Release a missing pin when its app is no longer running.
    pub fn update(&mut self, next: Vec<Source>, running: impl Fn(&str) -> bool, now: f64) {
        self.raw.clone_from(&next);
        let next = self.bridge(next, &running, now);
        let before = std::mem::replace(&mut self.sources, next);
        if let Some(pin) = &mut self.pin {
            if let Some(live) = self.sources.iter().find(|s| s.id == pin.id) {
                *pin = live.clone();
                self.selected.clone_from(&pin.id);
                return;
            }
            if self.sources.iter().any(|s| s.app == pin.app) || running(&pin.app) {
                if pin.playing {
                    pin.position = pin.at(crate::util::now_ms());
                    pin.playing = false;
                }
                pin.capabilities.clear();
                self.selected.clone_from(&pin.id);
                return;
            }
            self.pin = None;
        }
        let started = self.sources.iter().find(|s| s.playing && !before.iter().any(|b| b.id == s.id && b.playing));
        if let Some(source) = started {
            self.selected.clone_from(&source.id);
        }
        if !self.sources.iter().any(|s| s.id == self.selected) {
            let next = self.sources.iter().find(|s| s.playing).or(self.sources.first());
            self.selected = next.map_or_else(String::new, |s| s.id.clone());
        }
    }
    /// Recheck the last report when the gap timer expires.
    pub fn again(&mut self, running: impl Fn(&str) -> bool, now: f64) {
        self.update(self.raw.clone(), running, now);
    }
    /// Give the next track a full grace period after another skip.
    pub fn skipped(&mut self, now: f64) {
        if let Some(gap) = &mut self.gap {
            (gap.first, gap.since) = (now, now);
        }
    }
    /// Milliseconds until the next gap check, or zero when no check is needed.
    pub fn wait(&self) -> u32 {
        self.wait
    }
    fn bridge(&mut self, mut next: Vec<Source>, running: &impl Fn(&str) -> bool, now: f64) -> Vec<Source> {
        self.wait = 0;
        let place = self.sources.iter().position(|s| s.id == self.selected && !s.blank);
        let Some(was) = place.map(|i| self.sources[i].clone()) else {
            self.gap = None;
            return next;
        };
        let known = |s: &Source| self.sources.iter().any(|b| b.id == s.id);
        // End the gap when the selected source returns or its app first supplies complete music
        // metadata.
        let whole = |s: &Source| s.id == was.id && !s.blank && (s.lyrics() || !was.lyrics()) || s.app == was.app && !was.lyrics() && s.lyrics() && !known(s);
        let rival = self.pin.is_none() && next.iter().any(|s| s.app != was.app && s.playing && !self.sources.iter().any(|b| b.id == s.id && b.playing));
        if next.iter().any(whole) || rival {
            self.gap = None;
            return next;
        }
        // An already-open sibling tab is not a replacement for the selected source.
        let instead = next.iter().find(|s| s.app == was.app && !s.blank && (s.id == was.id || !known(s)));
        let title = instead.map_or("", |s| &s.title);
        let gap = self.gap.get_or_insert(Gap { first: now, since: now, title: String::new() });
        if !title.is_empty() && gap.title != title {
            gap.title = title.to_owned();
            gap.since = now;
        }
        let limit = if instead.is_some() { REPLACED } else { SILENT };
        let left = (limit - (now - gap.since)).min(SILENT - (now - gap.first));
        if left <= 0.0 || !running(&was.app) {
            self.gap = None;
            return next;
        }
        self.wait = left.ceil() as u32;
        // Retain the last complete track while its app is still reporting incomplete
        // replacements.
        next.retain(|s| s.app != was.app || s.id != was.id && !s.blank && self.sources.iter().any(|b| b.id == s.id));
        next.insert(place.unwrap_or(0).min(next.len()), was);
        next
    }
    pub fn current(&self) -> Option<&Source> {
        self.sources.iter().find(|s| s.id == self.selected).or(self.pin.as_ref())
    }
    /// Include a held pin even if Windows no longer lists that source.
    pub fn list(&self) -> Vec<&Source> {
        let held = self.pin.iter().filter(|pin| !self.sources.iter().any(|s| s.id == pin.id));
        held.chain(&self.sources).collect()
    }
    pub fn pinned(&self) -> bool {
        self.pin.is_some()
    }
    pub fn pin(&mut self, value: bool) {
        self.pin = if value { self.current().cloned() } else { None };
        if !value && !self.sources.iter().any(|s| s.id == self.selected) {
            self.update(self.raw.clone(), |_| false, 0.0);
        }
    }
    /// Selecting a source manually also pins it.
    pub fn select(&mut self, id: &str) {
        if let Some(source) = self.sources.iter().find(|s| s.id == id) {
            self.selected = id.to_owned();
            self.pin = Some(source.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn source(app: &str, page: &str, playing: bool, music: bool) -> Source {
        Source {
            id: format!("{app}|{page}"), app: app.into(), title: page.into(), playing, music,
            capabilities: vec!["pause"], ..Default::default()
        }
    }
    /// Advance the test clock beyond either grace period.
    fn tick() -> f64 {
        use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
        static NOW: AtomicU32 = AtomicU32::new(0);
        f64::from(NOW.fetch_add(60_000, Relaxed))
    }
    fn shown(r: &Registry) -> &str {
        &r.current().unwrap().title
    }
    #[test]
    fn a_page_never_takes_a_pinned_browser_song() {
        // The browser reuses one Windows session for a different page.
        let mut r = Registry::default();
        r.update(vec![source("companion", "music", true, true)], |_| true, tick());
        r.pin(true);
        r.update(vec![source("companion", "x.com", true, false)], |_| true, tick());
        r.again(|_| true, tick());
        assert_eq!(shown(&r), "music");
        let held = r.current().unwrap();
        assert!(!held.playing && held.capabilities.is_empty(), "a held song must not control x.com");
        assert_eq!(r.list().len(), 2);
        r.update(vec![source("companion", "music", true, true)], |_| true, tick());
        assert!(r.pinned() && r.current().unwrap().playing && !r.current().unwrap().capabilities.is_empty());
        // A paused track keeps its pin when another app starts playback.
        r.update(vec![source("companion", "music", false, true), source("chrome", "youtube", true, true)], |_| true, tick());
        assert_eq!(shown(&r), "music");
        // Unpinning a missing track falls back to a live source.
        r.update(vec![source("companion", "x.com", true, false)], |_| true, tick());
        r.again(|_| true, tick());
        r.pin(false);
        assert_eq!(shown(&r), "x.com");
    }
    #[test]
    fn without_a_pin_the_newest_wins() {
        let mut r = Registry::default();
        r.update(vec![source("spotify", "song", true, true)], |_| true, tick());
        r.update(vec![source("chrome", "x.com", true, false), source("spotify", "song", true, true)], |_| true, tick());
        assert_eq!(shown(&r), "x.com");
        r.update(vec![source("chrome", "x.com", false, false), source("spotify", "song", true, true)], |_| true, tick());
        assert_eq!(shown(&r), "x.com", "a pause alone is not a new source");
        r.update(vec![source("tidal", "other", true, true), source("spotify", "song", false, true)], |_| true, tick());
        assert_eq!(shown(&r), "other");
    }
    #[test]
    fn quitting_the_pinned_app_releases_it() {
        let mut r = Registry::default();
        r.update(vec![source("spotify", "song", true, true)], |_| true, tick());
        r.pin(true);
        r.update(vec![source("chrome", "clip", true, false)], |app| app != "spotify", tick());
        assert_eq!(shown(&r), "clip");
        assert!(!r.pinned());
        r.select("chrome|clip");
        assert!(r.pinned(), "choosing a source keeps it");
        r.update(vec![], |_| false, tick());
        assert!(r.current().is_none());
    }
    #[test]
    fn skipping_songs_keeps_the_dock() {
        let song = |title: &str| Source { title: title.into(), artist: "artist".into(), ..source("companion", "music", true, true) };
        let blank = || Source { title: "Media".into(), blank: true, ..source("companion", "media", false, false) };
        let mut r = Registry::default();
        r.update(vec![song("one")], |_| true, 0.0);
        // The session is gone for a moment, then comes back without a name.
        r.update(vec![], |_| true, 100.0);
        assert_eq!((shown(&r), r.wait()), ("one", 10_000));
        r.update(vec![blank()], |_| true, 400.0);
        assert_eq!((shown(&r), r.list().len()), ("one", 1));
        // The title arrives before the artist, under the same or another id.
        r.update(vec![Source { artist: String::new(), ..song("two") }], |_| true, 600.0);
        assert_eq!(shown(&r), "one");
        r.update(vec![source("companion", "media", true, false)], |_| true, 700.0);
        assert_eq!(shown(&r), "one");
        r.update(vec![song("two")], |_| true, 900.0);
        assert_eq!((shown(&r), r.wait()), ("two", 0));
        // A new gap gets the full grace period.
        r.update(vec![], |_| true, 9_000.0);
        assert_eq!((shown(&r), r.wait()), ("two", 10_000));
        r.again(|_| true, 19_001.0);
        assert!(r.current().is_none());
    }
    #[test]
    fn fast_skipping_has_time_for_every_song() {
        let song = |title: &str| Source { title: title.into(), artist: "artist".into(), ..source("companion", "music", true, true) };
        let part = |title: &str| Source { title: title.into(), ..source("companion", "media", true, false) };
        let mut r = Registry::default();
        r.update(vec![song("one")], |_| true, 0.0);
        for (i, title) in ["two", "three", "four", "five"].into_iter().enumerate() {
            r.update(vec![part(title)], |_| true, 1_000.0 * (i as f64 + 1.0));
            assert_eq!((shown(&r), r.wait()), ("one", 1_500));
        }
        // Repeated provisional titles must not extend the total grace period.
        for i in 5..=11 {
            r.update(vec![part(&i.to_string())], |_| true, 1_000.0 * f64::from(i));
        }
        assert_eq!(shown(&r), "11");
        // Another skip restarts the grace period.
        r.update(vec![song("six")], |_| true, 20_000.0);
        r.update(vec![], |_| true, 21_000.0);
        r.skipped(29_000.0);
        r.again(|_| true, 31_500.0);
        assert_eq!((shown(&r), r.wait()), ("six", 7_500));
    }
    #[test]
    fn a_sibling_or_a_rival_does_not_shorten_the_wait() {
        let mut r = Registry::default();
        let clip = || source("companion", "clip", false, false);
        r.update(vec![source("companion", "music", true, true), clip()], |_| true, 0.0);
        r.update(vec![clip()], |_| true, 100.0);
        assert_eq!((shown(&r), r.wait()), ("music", 10_000));
        r.update(vec![source("companion", "music", true, true), clip()], |_| true, 200.0);
        r.pin(true);
        r.update(vec![clip(), source("chrome", "video", true, false)], |_| true, 300.0);
        let held = r.current().unwrap();
        assert!(shown(&r) == "music" && held.playing && !held.capabilities.is_empty(), "a pinned song keeps its controls between songs");
    }
    #[test]
    fn a_real_change_is_still_a_change() {
        let mut r = Registry::default();
        r.update(vec![source("companion", "music", true, true)], |_| true, 0.0);
        r.update(vec![source("companion", "x.com", true, false)], |_| true, 100.0);
        assert_eq!((shown(&r), r.wait()), ("music", 1_500));
        r.again(|_| true, 1_600.0);
        assert_eq!((shown(&r), r.wait()), ("x.com", 0));
        // An app starting or exiting is not an inter-track gap.
        r.update(vec![source("tidal", "song", true, true)], |_| true, 1_700.0);
        assert_eq!(shown(&r), "song");
        r.update(vec![], |_| false, 1_800.0);
        assert!(r.current().is_none());
    }
}
