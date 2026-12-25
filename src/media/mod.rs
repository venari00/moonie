//! Read Windows media sessions on change. While the player is visible, poll once a second as well
//! to refresh volume.
pub mod apps;
mod audio;
pub mod jump;
pub mod registry;

use crate::{app, util::now_ms};
use std::{
    cell::Cell,
    collections::HashMap,
    sync::mpsc::{Receiver, Sender, channel},
    time::Duration,
};
use windows::{
    Foundation::TypedEventHandler,
    Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Win32::System::{Com::*, WinRT::CreateStreamOverRandomAccessStream},
    core::Result,
};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Source {
    /// Session ID. For browsers it also distinguishes the media source.
    pub id: String,
    /// The app's Windows identity.
    pub app: String,
    pub name: String,
    pub title: String,
    /// The source had no title; `title` contains a display fallback.
    pub blank: bool,
    pub artist: String,
    pub album: String,
    /// The music service or website, when it is known.
    pub host: String,
    pub music: bool,
    pub artwork: String,
    pub playing: bool,
    pub duration: f64,
    pub position: f64,
    /// Unix time in milliseconds at which `position` was sampled.
    pub sampled: f64,
    pub volume: Option<(f64, bool)>,
    pub capabilities: Vec<&'static str>,
}
impl Source {
    pub fn at(&self, now: f64) -> f64 {
        let run = if self.playing { 0f64.max(now - self.sampled) / 1000.0 } else { 0.0 };
        let position = self.position + run;
        if self.duration > 0.0 { position.min(self.duration) } else { position }
    }
    pub fn can(&self, action: &str) -> bool {
        self.capabilities.contains(&action)
    }
    /// Lyrics require a music source with both a title and an artist.
    pub fn lyrics(&self) -> bool {
        self.music && !self.title.is_empty() && !self.artist.is_empty()
    }
    /// Limit genre lookups to likely songs. Episode markers, generic YouTube video and
    /// out-of-range durations are excluded.
    pub fn song(&self) -> bool {
        let episode = self.title.to_lowercase().split(|c: char| !c.is_alphanumeric()).any(|word| {
            word.strip_prefix('s').and_then(|rest| rest.split_once('e'))
                .is_some_and(|(s, e)| [s, e].iter().all(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())))
        });
        self.lyrics() && !self.blank && !episode && self.host != "www.youtube.com" && (30.0..=1200.0).contains(&self.duration)
    }
}
#[derive(Clone, Debug)]
pub struct Picture {
    pub mime: String,
    pub bytes: Vec<u8>,
}
#[derive(Debug)]
pub struct Found {
    pub source: Source,
    pub picture: Option<Picture>,
}
#[derive(Clone, Debug)]
pub enum Command {
    Changed,
    /// Poll the mixer while the dock player is visible.
    Watch(bool),
    Act { id: String, action: String, value: Option<f64> },
    Stop,
}
pub struct Media {
    tx: Sender<Command>,
    watched: Cell<bool>,
}
impl Media {
    pub fn start() -> Self {
        let (tx, rx) = channel();
        let events = tx.clone();
        let _ = std::thread::Builder::new().name("media".into()).spawn(move || unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _ = serve(rx, events);
            CoUninitialize();
        });
        Self { tx, watched: Cell::new(false) }
    }
    pub fn send(&self, command: Command) {
        let _ = self.tx.send(command);
    }
    pub fn watch(&self, on: bool) {
        if self.watched.replace(on) != on {
            self.send(Command::Watch(on));
        }
    }
}
impl Drop for Media {
    fn drop(&mut self) {
        self.send(Command::Stop);
    }
}

pub fn bytes(stream: &IStream, limit: usize) -> Vec<u8> {
    unsafe {
        let _ = stream.Seek(0, STREAM_SEEK_SET, None);
        let mut all = Vec::new();
        let mut part = vec![0u8; 65536];
        loop {
            let mut n = 0;
            let _ = stream.Read(part.as_mut_ptr().cast(), part.len() as u32, Some(&mut n));
            if n == 0 {
                return all;
            }
            all.extend_from_slice(&part[..n as usize]);
            if all.len() > limit {
                return Vec::new();
            }
        }
    }
}

struct Known {
    session: Session,
    /// Title, artist and album used to detect stale cover art.
    track: (String, String, String),
    picture: Option<Picture>,
    /// Disambiguate concurrent sessions with the same base ID until they close.
    base: String,
    slot: usize,
    /// Remember the title, artist, host and music flag when a browser tab moves to the
    /// background.
    page: (String, String, String, bool),
}
fn serve(rx: Receiver<Command>, events: Sender<Command>) -> Result<()> {
    let manager = Manager::RequestAsync()?.join()?;
    let changed = events.clone();
    manager.SessionsChanged(&TypedEventHandler::new(move |_, _| {
        let _ = changed.send(Command::Changed);
        Ok(())
    }))?;
    let mut known: Vec<Known> = Vec::new();
    let mut names: HashMap<String, String> = HashMap::new();
    let mut watch = false;
    let mut last: Vec<Source> = Vec::new();
    events.send(Command::Changed).ok();
    loop {
        // No mixer event is subscribed here. Poll while the player is visible; otherwise wait for
        // session changes.
        let command = if watch {
            rx.recv_timeout(Duration::from_secs(1)).unwrap_or(Command::Changed)
        } else {
            let Ok(command) = rx.recv() else { return Ok(()) };
            command
        };
        let mut acts = Vec::new();
        let mut take = |command| {
            match command {
                Command::Changed => {}
                Command::Watch(value) => watch = value,
                Command::Act { id, action, value } => acts.push((id, action, value)),
                Command::Stop => return false,
            }
            true
        };
        if !take(command) {
            return Ok(());
        }
        // Coalesce a track change's separate metadata, playback and timeline events.
        while let Ok(more) = rx.recv_timeout(Duration::from_millis(25)) {
            if !take(more) {
                return Ok(());
            }
        }
        let moved = !acts.is_empty();
        for (id, action, value) in acts {
            // Allow another skip before the only session for this app has new track metadata.
            let app = id.split(['|', '#']).next().unwrap_or_default();
            let alone = last.iter().filter(|s| s.app == app).count() == 1;
            let skip = matches!(action.as_str(), "next" | "previous");
            let nameless = || last.iter().position(|s| alone && s.app == app && (s.blank || skip && s.artist.is_empty()));
            let row = last.iter().position(|s| s.id == id).or_else(nameless);
            if let Some((source, entry)) = row.and_then(|i| last.get(i).zip(known.get(i))) {
                let _ = act(source, &entry.session, &action, value);
            }
        }
        if moved {
            std::thread::sleep(Duration::from_millis(60));
        }
        let found = read(&manager, &events, &mut known, &mut names, watch);
        last = found.iter().map(|f| f.source.clone()).collect();
        app::post(app::Event::Media(found));
    }
}

fn read(manager: &Manager, events: &Sender<Command>, known: &mut Vec<Known>, names: &mut HashMap<String, String>, volume: bool) -> Vec<Found> {
    let sessions: Vec<Session> = manager.GetSessions().map(|all| all.into_iter().collect()).unwrap_or_default();
    let mut next: Vec<Known> = Vec::new();
    let mut found = Vec::new();
    let titles = apps::titles();
    known.retain(|k| sessions.contains(&k.session));
    for session in sessions {
        let old = known.iter().position(|k| k.session == session);
        let mut entry = match old {
            Some(i) => known.swap_remove(i),
            None => {
                let _ = follow(&session, events);
                Known { session, track: Default::default(), picture: None, base: String::new(), slot: 0, page: Default::default() }
            }
        };
        if let Ok(mut source) = describe(&mut entry) {
            source.name = names.entry(source.app.clone()).or_insert_with(|| apps::name(&source.app)).clone();
            apps::classify(&mut source, &titles);
            // Two windows of one browser can play the same kind of page.
            if entry.base != source.id {
                entry.base.clone_from(&source.id);
                let taken = |slot: &usize| known.iter().chain(&next).any(|k| k.base == source.id && k.slot == *slot);
                entry.slot = (1..).find(|slot| !taken(slot)).unwrap_or(1);
            }
            if entry.slot > 1 {
                source.id = format!("{}#{}", source.id, entry.slot);
            }
            if !source.host.is_empty() {
                entry.page = (source.title.clone(), source.artist.clone(), source.host.clone(), source.music);
            } else if entry.page.0 == source.title && entry.page.1 == source.artist {
                source.host.clone_from(&entry.page.2);
                source.music |= entry.page.3;
            }
            if volume {
                source.volume = audio::read(&source.app);
                if source.volume.is_some() {
                    source.capabilities.extend(["volume", "mute"]);
                }
            }
            found.push(Found { source, picture: entry.picture.clone() });
            next.push(entry);
        }
    }
    *known = next;
    found
}
fn follow(session: &Session, events: &Sender<Command>) -> Result<()> {
    macro_rules! tell {
        () => {{
            let events = events.clone();
            TypedEventHandler::new(move |_, _| {
                let _ = events.send(Command::Changed);
                Ok(())
            })
        }};
    }
    session.MediaPropertiesChanged(&tell!())?;
    session.PlaybackInfoChanged(&tell!())?;
    session.TimelinePropertiesChanged(&tell!())?;
    Ok(())
}
const SECOND: f64 = 1e7;
/// Windows media timestamps use 100 ns ticks since 1601; `EPOCH` is the Unix epoch offset in
/// seconds.
const EPOCH: f64 = 11_644_473_600.0;
fn describe(entry: &mut Known) -> Result<Source> {
    let session = &entry.session;
    let app = session.SourceAppUserModelId()?.to_string();
    let text = session.TryGetMediaPropertiesAsync()?.join()?;
    let info = session.GetPlaybackInfo()?;
    let time = session.GetTimelineProperties()?;
    let controls = info.Controls()?;
    let status = info.PlaybackStatus()?;
    let seconds = |v: windows::Foundation::TimeSpan| v.Duration as f64 / SECOND;
    let start = seconds(time.StartTime()?);
    let duration = 0f64.max(seconds(time.EndTime()?) - start);
    let playing = status == Status::Playing;
    let now = now_ms();
    let updated = time.LastUpdatedTime()?.UniversalTime as f64 / SECOND;
    let sampled = if updated > 0.0 { (updated - EPOCH) * 1000.0 } else { now };
    let position = 0f64.max(seconds(time.Position()?) - start);
    let track = (text.Title()?.to_string(), text.Artist()?.to_string(), text.AlbumTitle()?.to_string());
    // Cover art can arrive after the title. Discard the previous track's picture on a metadata
    // change.
    if entry.track != track || entry.picture.is_none() {
        entry.picture = text.Thumbnail().ok().and_then(|image| {
            let stream = image.OpenReadAsync().ok()?.join().ok()?;
            let mime = stream.ContentType().map(|m| m.to_string()).unwrap_or_default();
            let plain: IStream = unsafe { CreateStreamOverRandomAccessStream(&stream).ok()? };
            let bytes = bytes(&plain, 8 << 20);
            let mime = if mime.starts_with("image/") { mime.split(',').next().unwrap_or("").to_owned() } else { "image/png".into() };
            (!bytes.is_empty()).then_some(Picture { mime, bytes })
        });
        entry.track = track.clone();
    }
    let mut capabilities = Vec::new();
    let toggle = controls.IsPlayPauseToggleEnabled()?;
    for (on, name) in [
        (controls.IsPlayEnabled()? || toggle, "play"),
        (controls.IsPauseEnabled()? || toggle, "pause"),
        (controls.IsPreviousEnabled()?, "previous"),
        (controls.IsNextEnabled()?, "next"),
    ] {
        if on {
            capabilities.push(name);
        }
    }
    if controls.IsPlaybackPositionEnabled()? && duration > 0.0 {
        capabilities.extend(["seek", "backward", "forward"]);
    }
    let (title, artist, album) = track;
    let mut source = Source {
        blank: title.trim().is_empty(),
        title: if title.trim().is_empty() { "Media".into() } else { crate::util::clip(&title, 300) },
        artist: crate::util::clip(&artist, 200),
        album: crate::util::clip(&album, 300),
        app, playing, duration, position, sampled, capabilities,
        ..Default::default()
    };
    // Extrapolate to the current time and store that time as the new sample origin.
    source.position = source.at(now);
    source.sampled = now;
    Ok(source)
}
fn act(source: &Source, session: &Session, action: &str, value: Option<f64>) -> Result<()> {
    let to = |seconds: f64| -> Result<()> {
        let start = session.GetTimelineProperties()?.StartTime()?.Duration;
        let at = seconds.clamp(0.0, 0f64.max(source.duration - 0.25));
        session.TryChangePlaybackPositionAsync(start + (at * SECOND) as i64)?.join()?;
        Ok(())
    };
    match action {
        "play" => drop(session.TryPlayAsync()?.join()?),
        "pause" => drop(session.TryPauseAsync()?.join()?),
        "previous" => drop(session.TrySkipPreviousAsync()?.join()?),
        "next" => drop(session.TrySkipNextAsync()?.join()?),
        "backward" => to(source.at(now_ms()) - 10.0)?,
        "forward" => to(source.at(now_ms()) + 10.0)?,
        "seek" => to(value.unwrap_or(0.0))?,
        "volume" => {
            let level = value.unwrap_or(1.0);
            audio::set(&source.app, Some(level), (level > 0.0).then_some(false));
        }
        "mute" => {
            let muted = source.volume.is_some_and(|(_, muted)| muted);
            audio::set(&source.app, None, Some(!muted));
        }
        _ => {}
    }
    Ok(())
}

#[test]
fn only_songs_are_songs() {
    let song = Source { title: "Dracula".into(), artist: "Tame Impala".into(), music: true, duration: 205.0, ..Default::default() };
    assert!(song.song());
    for other in [
        Source { music: false, ..song.clone() },
        Source { title: "S01E01 - eps1.0_hellofriend.mov".into(), artist: "Mr. Robot".into(), ..song.clone() },
        Source { title: "V for Vendetta".into(), duration: 7953.0, ..song.clone() },
        Source { host: "www.youtube.com".into(), ..song.clone() },
        Source { duration: 0.0, ..song.clone() },
        Source { artist: String::new(), ..song.clone() },
    ] {
        assert!(!other.song(), "{}", other.title);
    }
    assert!(Source { title: "She's Electric".into(), ..song }.song());
}
