//! The UI thread owns the dock state. Workers and window callbacks queue events here.
use crate::{
    dictation::{Provider, keys, model},
    display::{self, Display},
    geometry::{Area, Layout, Needs, Placement, Point, Seam, Sides, framed, place, steady},
    media::{Command, Found, Media, Source, apps, jump::Jump, registry::Registry},
    model::{Dock, Intent, Mode, Press, Voice},
    net,
    store::{Settings, Spot, Shortcut},
    surface::Surface,
    tray,
    util::{now_ms, ticks},
    voice::Dictation,
    watch::{self, Nest},
    web, words,
};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, VecDeque},
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
    },
    time::Instant,
};
use windows::Win32::{
    Foundation::*,
    System::Threading::GetCurrentThreadId,
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

#[derive(Debug)]
pub enum Event {
    Page(Value),
    PageFailed(i32),
    /// A worker's reply to a page request.
    Reply(u64, Value),
    Media(Vec<Found>),
    Voice(Value),
    Drag,
    Foreground,
    /// The foreground window's full-screen state or system power changed.
    State,
    Displays,
    Timer(usize),
    Hotkey(i32),
    Tray(tray::Click),
    /// A second instance requested settings.
    Again,
}
static QUEUE: Mutex<VecDeque<Event>> = Mutex::new(VecDeque::new());
static THREAD: AtomicU32 = AtomicU32::new(0);
pub fn post(event: Event) {
    QUEUE.lock().unwrap().push_back(event);
    let _ = unsafe { PostThreadMessageW(THREAD.load(Ordering::Relaxed), WM_APP, WPARAM(0), LPARAM(0)) };
}

const CARRY: usize = 10;
const GAP: usize = 16;
const SETTLE: usize = 17;
const NOTICE: usize = 11;
const HOLD: usize = 12;
const NEST: usize = 13;
const KEYS: usize = 14;
const RAISE: usize = 15;
const TALK: i32 = 1;
const ESCAPE: i32 = 2;
const PLAYER: i32 = 3;

struct Grab {
    /// Offset from the pointer to the anchor in logical pixels.
    hand: Point,
    anchor: Point,
    epoch: u32,
    at: Instant,
}
#[derive(Clone, Copy)]
struct Seat {
    on: usize,
    anchor: Point,
    sides: Sides,
}
/// Last media update sent to the page. Ignore later samples that match its extrapolated position.
#[derive(Default)]
struct Shown {
    key: String,
    position: f64,
    playing: bool,
    sampled: f64,
    revision: u32,
}
struct App {
    surface: Surface,
    settings: Settings,
    dock: Dock,
    displays: Vec<Display>,
    saved: Option<Spot>,
    seat: Option<Seat>,
    carry: Option<u32>,
    grab: Option<Grab>,
    dragged: bool,
    pregrab: Option<Grab>,
    ready: bool,
    epoch: u32,
    media: Option<Media>,
    registry: Registry,
    jump: Option<Jump>,
    pictures: HashMap<String, String>,
    volumes: HashMap<String, (f64, bool)>,
    shown: Shown,
    lyrics: bool,
    /// Restore the player after dictation. The value records whether lyrics were open.
    resume: Option<bool>,
    card: bool,
    refused: bool,
    voice: Dictation,
    voiced: u32,
    hold: Option<Instant>,
    keys: [bool; 3],
    /// Suspend the dictation hotkey while the settings card records its replacement.
    listening: bool,
    nest: Nest,
    plugged: bool,
    crashes: Vec<Instant>,
}

pub fn run() -> windows::core::Result<()> {
    THREAD.store(unsafe { GetCurrentThreadId() }, Ordering::Relaxed);
    let surface = Surface::create()?;
    let settings = Settings::load();
    let displays = display::all();
    let mut app = App {
        saved: Spot::load(&displays),
        surface, settings, displays,
        dock: Dock::default(), seat: None, carry: None, grab: None, dragged: false, pregrab: None, ready: false, epoch: u32::MAX,
        media: None, registry: Registry::default(), jump: None, pictures: HashMap::new(), volumes: HashMap::new(), shown: Shown::default(),
        lyrics: false, resume: None, card: false, refused: false, voice: Dictation::new(), voiced: 0, hold: None, keys: [false; 3], listening: false,
        nest: Nest::default(), plugged: watch::power().plugged, crashes: Vec::new(),
    };
    app.relocate();
    app.services();
    app.position();
    watch::start(app.surface.hwnd);
    if !crate::surface::hidden() {
        tray::add(app.surface.hwnd);
    }
    let mut message = MSG::default();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        unsafe {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);
        }
        loop {
            let event = QUEUE.lock().unwrap().pop_front();
            let Some(event) = event else { break };
            app.handle(event);
        }
    }
    tray::remove(app.surface.hwnd);
    Ok(())
}

impl App {
    fn handle(&mut self, event: Event) {
        match event {
            Event::Page(message) => self.page(&message),
            Event::PageFailed(kind) => self.failed(kind),
            Event::Reply(id, data) => self.surface.reply(id, data),
            Event::Media(found) => self.found(found),
            Event::Voice(event) => {
                if event["event"] == "level" {
                    if self.voice.state == Voice::Recording {
                        self.surface.send("dictation-dock-level", event["value"].clone());
                    }
                } else {
                    self.voice.event(&event, &self.settings, self.surface.hwnd);
                    self.spoken();
                }
            }
            Event::Drag => {
                if self.carry.is_some() {
                    self.follow();
                }
            }
            // The new foreground app can bring its own topmost windows above the dock.
            Event::Foreground => {
                if unsafe { GetForegroundWindow() } != self.surface.hwnd {
                    self.let_go();
                }
                self.timer(RAISE, 120);
            }
            Event::State => {
                let power = watch::power();
                if power.plugged && !std::mem::replace(&mut self.plugged, power.plugged) {
                    self.surface.send("desktop-dock-cue", "charging".into());
                }
                self.plugged = power.plugged;
                self.publish();
            }
            Event::Displays => {
                self.pregrab = None;
                self.displays = display::all();
                self.drop_carry(false);
                self.relocate();
                self.position();
            }
            Event::Timer(id) => self.due(id),
            Event::Hotkey(TALK) => {
                self.let_go();
                if self.hold.is_none() && self.voice.toggle(&self.settings) {
                    self.hold = Some(Instant::now());
                    self.timer(HOLD, 20);
                }
                self.spoken();
            }
            Event::Hotkey(ESCAPE) => {
                self.voice.cancel();
                self.spoken();
            }
            Event::Hotkey(_) => self.intent(Press::Shortcut),
            Event::Tray(tray::Click::Settings) | Event::Again => self.open_card(true),
            Event::Tray(tray::Click::Menu) => match tray::menu(self.surface.hwnd) {
                Some(tray::Choice::Settings) => self.open_card(true),
                Some(tray::Choice::Quit) => unsafe { PostQuitMessage(0) },
                None => {}
            },
            Event::Tray(tray::Click::Lost) => tray::add(self.surface.hwnd),
        }
    }
    fn timer(&self, id: usize, wait: u32) {
        unsafe {
            if wait == 0 {
                let _ = KillTimer(Some(self.surface.hwnd), id);
            } else {
                SetTimer(Some(self.surface.hwnd), id, wait, None);
            }
        }
    }
    fn due(&mut self, id: usize) {
        match id {
            SETTLE => {
                self.timer(SETTLE, 0);
                self.surface.solid(false);
            }
            GAP => {
                self.timer(GAP, 0);
                self.registry.again(apps::running, ticks());
                self.timer(GAP, self.registry.wait());
                self.sampled();
            }
            CARRY => {
                self.drop_carry(true);
                self.surface.solid(false);
                self.position();
            }
            NOTICE => {
                self.voice.dismiss();
                self.spoken();
            }
            HOLD => {
                let Some(since) = self.hold else { return };
                let long = since.elapsed().as_millis() >= 350;
                if unsafe { GetAsyncKeyState(i32::from(self.settings.shortcut.key)) } < 0 {
                    if long && !self.voice.held && self.voice.state == Voice::Recording {
                        self.voice.held = true;
                        self.publish();
                    }
                    self.timer(HOLD, 20);
                } else {
                    self.hold = None;
                    if long {
                        // If the user releases the key before capture starts, cancel rather than
                        // transcribe.
                        if self.voice.state == Voice::Arming { self.voice.cancel() } else { self.voice.stop() }
                    }
                    self.spoken();
                }
            }
            NEST => {
                let area = self.displays[self.on()].work;
                if self.nest.check(watch::idle_seconds(), chance(), || watch::panes(area)) {
                    self.publish();
                } else if let Some(wait) = self.nest.timer() {
                    self.timer(NEST, wait);
                }
            }
            KEYS => self.hotkeys(),
            RAISE => {
                if self.ready && !watch::covered() {
                    self.surface.raise();
                }
            }
            _ => {}
        }
    }

    fn services(&mut self) {
        let (media, dictation) = (self.settings.media, self.settings.dictation);
        if self.dock.media != media {
            self.dock.enable(Mode::Media, media);
        }
        if self.dock.dictation != dictation {
            if !dictation {
                self.voice.cancel();
                self.voice.dismiss();
            }
            self.dock.enable(Mode::Dictation, dictation);
        }
        if media && self.media.is_none() {
            self.media = Some(Media::start());
        } else if !media {
            self.media = None;
            self.lyrics = false;
            self.registry = Registry::default();
            self.shown = Shown { revision: self.shown.revision, ..Default::default() };
        }
        self.hotkeys();
        self.spoken();
    }
    /// Register shortcuts only while needed. Retry unavailable dictation and player shortcuts
    /// every five seconds.
    fn hotkeys(&mut self) {
        // A hidden test instance must not claim global shortcuts.
        if crate::surface::hidden() {
            return;
        }
        let hwnd = Some(self.surface.hwnd);
        let talk = self.settings.shortcut;
        let held = [(talk.ctrl, MOD_CONTROL), (talk.alt, MOD_ALT), (talk.shift, MOD_SHIFT), (talk.win, MOD_WIN)].into_iter()
            .filter(|(on, _)| *on).fold(HOT_KEY_MODIFIERS(0), |all, (_, one)| all | one);
        let wanted = [
            (TALK, self.settings.dictation && !self.listening, held, VIRTUAL_KEY(talk.key)),
            (ESCAPE, self.voice.state.busy(), HOT_KEY_MODIFIERS(0), VK_ESCAPE),
            (PLAYER, self.settings.media, MOD_CONTROL | MOD_ALT, VIRTUAL_KEY(u16::from(b'M'))),
        ];
        let mut missing = false;
        for (slot, (id, on, modifiers, key)) in wanted.into_iter().enumerate() {
            unsafe {
                if on && !self.keys[slot] {
                    self.keys[slot] = RegisterHotKey(hwnd, id, modifiers | MOD_NOREPEAT, u32::from(key.0)).is_ok();
                    missing |= !self.keys[slot] && id != ESCAPE;
                } else if !on && self.keys[slot] {
                    let _ = UnregisterHotKey(hwnd, id);
                    self.keys[slot] = false;
                }
            }
        }
        self.timer(KEYS, if missing { 5000 } else { 0 });
    }
    fn open_card(&mut self, open: bool) {
        if self.card != open {
            self.card = open;
            if std::mem::take(&mut self.listening) {
                self.hotkeys();
            }
            self.refused = false;
            if open && self.dock.player() {
                self.dock.fold();
            }
            self.surface.activate(open);
        }
        self.position();
    }
    fn configure(&mut self, change: &Value) {
        let before = self.settings.clone();
        for (name, slot) in [("media", &mut self.settings.media), ("genreLookup", &mut self.settings.genre_lookup), ("dictation", &mut self.settings.dictation), ("interactions", &mut self.settings.interactions)] {
            if let Some(value) = change[name].as_bool() {
                *slot = value;
            }
        }
        if let Some(value) = change["sassiness"].as_u64() {
            self.settings.sassiness = value.min(100) as u8;
        }
        let provider = |v: &Value| serde_json::from_value::<Provider>(v.clone()).ok();
        if let Some(value) = provider(&change["provider"]) {
            self.settings.provider = Some(value);
            self.refused = false;
        }
        if let Some(listening) = change["listening"].as_bool() {
            self.listening = listening;
            self.hotkeys();
        }
        if let Some(value) = serde_json::from_value::<Shortcut>(change["shortcut"].clone()).ok().filter(|s| s.sound()) {
            self.listening = false;
            if std::mem::take(&mut self.keys[0]) {
                let _ = unsafe { UnregisterHotKey(Some(self.surface.hwnd), TALK) };
            }
            self.settings.shortcut = value;
            self.hotkeys();
        }
        if let Some(key) = change["key"].as_str() {
            let provider = keys::chosen(&self.settings);
            self.refused = !keys::save(&mut self.settings, provider, key);
        }
        if self.settings != before {
            self.settings.save();
            self.services();
        }
        self.position();
    }

    fn spoken(&mut self) {
        if self.voice.state != Voice::Idle {
            self.step_aside();
        }
        self.dock.voice(self.voice.state);
        if self.voiced != self.voice.revision {
            self.voiced = self.voice.revision;
            self.timer(NOTICE, match self.voice.state {
                Voice::Recovery if self.voice.safe() => 5000,
                Voice::Error => 3500,
                _ => 0,
            });
            self.hotkeys();
        }
        if self.voice.state == Voice::Idle && let Some(lyrics) = self.resume.take()
            && self.settings.media && !self.card && self.registry.current().is_some() {
            self.dock.select(Mode::Media, true);
            self.lyrics = lyrics;
        }
        self.publish();
    }
    /// Restore keyboard focus to the window that had it before the dock.
    fn let_go(&self) {
        if self.surface.typing() && !self.card {
            self.surface.activate(false);
        }
    }
    fn step_aside(&mut self) {
        if self.dock.player() {
            self.resume = Some(self.lyrics);
        }
    }

    fn on(&self) -> usize {
        self.seat.map_or_else(|| display::primary(&self.displays), |s| s.on).min(self.displays.len().saturating_sub(1))
    }
    fn relocate(&mut self) {
        self.seat = self.saved.as_ref().and_then(|spot| {
            let (on, anchor) = spot.find(&self.displays)?;
            Some(Seat { on, anchor, sides: spot.sides() })
        });
    }
    fn locate(&mut self) -> Placement {
        let on = self.on();
        let needs = Needs { media: self.settings.media, card: self.settings.media || self.card, comments: self.settings.interactions };
        let area = self.displays[on].area();
        let carry = self.carry.is_some();
        let zoom = self.displays.iter().fold(1.0, |most: f64, d| most.max(d.scale)) / self.displays[on].scale;
        match &mut self.seat {
            Some(seat) => {
                let seam = display::seam(&self.displays, on, seat.anchor.y);
                let found = place(area, needs, carry, Some(seat.anchor), seat.sides, seam);
                seat.sides = found.sides;
                framed(steady(found, area, needs, seam), zoom)
            }
            None => framed(place(area, needs, carry, None, Sides::default(), Seam::default()), zoom),
        }
    }
    fn apply(&mut self) -> Layout {
        let found = self.locate();
        let display = &self.displays[self.on()];
        self.surface.place(display.physical(found.bounds), display.scale);
        let spot = display.physical(Area { x: found.anchor.x - 40.0, y: found.anchor.y - 40.0, width: 0.0, height: 0.0 });
        watch::at(POINT { x: spot.x, y: spot.y });
        watch::refresh();
        self.remember();
        found.layout
    }
    fn position(&mut self) {
        if self.displays.is_empty() {
            return;
        }
        self.apply();
        self.publish();
    }
    /// Save side changes only for the stored monitor and anchor, not a temporary placement.
    fn remember(&mut self) {
        let (Some(seat), Some(saved)) = (&self.seat, &mut self.saved) else { return };
        if self.carry.is_none() && saved.display == self.displays[seat.on].id && saved.at == seat.anchor && saved.sides() != seat.sides {
            saved.side = seat.sides.side;
            saved.drop = seat.sides.drop;
            saved.save();
        }
    }
    fn can_carry(&self) -> bool {
        !watch::covered() && !(self.settings.dictation && self.voice.state.busy())
    }
    fn drop_carry(&mut self, commit: bool) {
        self.timer(CARRY, 0);
        let moved = self.carry.is_some() && self.dragged && self.seat.is_some();
        self.surface.carry(false);
        // Save the clamped drag position before leaving drag mode.
        let found = (moved && commit).then(|| self.locate());
        self.carry = None;
        self.grab = None;
        self.dragged = false;
        if let (Some(found), Some(seat)) = (found, &mut self.seat) {
            seat.anchor = found.anchor;
            seat.sides = found.sides;
            // Recalculate at the edge; the bounds differ outside drag mode.
            let found = self.locate();
            let on = self.on();
            let spot = Spot::new(&self.displays[on], found.anchor, found.sides);
            self.seat = Some(Seat { on, anchor: found.anchor, sides: found.sides });
            spot.save();
            self.saved = Some(spot);
        } else if moved {
            self.relocate();
        }
    }
    fn hand(&mut self, point: POINT) -> Grab {
        let anchor = self.locate().anchor;
        let at = self.displays[self.on()].local(point.x, point.y);
        Grab { hand: Point { x: anchor.x - at.x, y: anchor.y - at.y }, anchor, epoch: self.dock.epoch, at: Instant::now() }
    }
    /// A drag event carries no coordinates. Read the current cursor position here.
    fn follow(&mut self) {
        let Some(grab) = &self.grab else { return };
        let point = crate::surface::cursor();
        let hand = grab.hand;
        let before = self.locate().layout;
        let on = display::nearest(&self.displays, point.x, point.y);
        let at = self.displays[on].local(point.x, point.y);
        let sides = self.seat.map(|s| s.sides).unwrap_or_default();
        self.seat = Some(Seat { on, anchor: Point { x: at.x + hand.x, y: at.y + hand.y }, sides });
        self.dragged = true;
        if self.apply() != before {
            self.publish();
        }
    }
    fn carried(&mut self, value: &Value) {
        match value {
            Value::String(word) if word == "move" => {
                if self.carry.is_some() {
                    self.follow();
                }
                return;
            }
            Value::String(word) if word == "drop" => {
                self.pregrab = None;
                return;
            }
            Value::String(word) if word == "grab" => {
                // The next drag can reuse this offset for five seconds if the mode and anchor are
                // unchanged.
                self.pregrab = None;
                if self.carry.is_none() && self.can_carry() {
                    self.pregrab = Some(self.hand(crate::surface::cursor()));
                }
                return;
            }
            Value::Bool(true) => {
                if self.carry.is_some() || !self.can_carry() {
                    return;
                }
                let now = self.hand(crate::surface::cursor());
                let early = self.pregrab.take().filter(|g| g.epoch == now.epoch && g.at.elapsed().as_secs() < 5 && g.anchor == now.anchor);
                self.carry = Some(self.dock.epoch);
                self.surface.carry(true);
                self.dragged = false;
                let fresh = early.is_some();
                self.grab = early.or(Some(now));
                if fresh {
                    self.follow();
                }
                self.timer(CARRY, 30000);
            }
            Value::Bool(false) if self.carry.is_some() => self.drop_carry(true),
            _ => return,
        }
        self.position();
    }

    fn found(&mut self, found: Vec<Found>) {
        if !self.settings.media {
            return;
        }
        let mut fresh = HashMap::new();
        let sources = found.into_iter().map(|Found { mut source, picture }| {
            if let Some(picture) = picture {
                source.artwork = web::picture(&picture.mime, picture.bytes);
            }
            fresh.insert(source.id.clone(), source.artwork.clone());
            // The mixer is polled only while the player is visible. Reuse its last volume between
            // samples.
            match source.volume {
                Some(volume) => drop(self.volumes.insert(source.app.clone(), volume)),
                None => {
                    source.volume = self.volumes.get(&source.app).copied();
                    if source.volume.is_some() {
                        source.capabilities.extend(["volume", "mute"]);
                    }
                }
            }
            source
        }).collect();
        self.pictures = fresh;
        self.registry.update(sources, apps::running, ticks());
        self.timer(GAP, self.registry.wait());
        self.sampled();
    }
    /// With unchanged source metadata, a position within 0.4 seconds of the prediction needs no
    /// update.
    fn sampled(&mut self) {
        let now = now_ms();
        let current = self.registry.current().cloned();
        let sources: Vec<_> = self.registry.list().iter().map(|s| (s.id.clone(), s.title.clone())).collect();
        let still = current.as_ref().map(|s| Source { position: 0.0, sampled: 0.0, ..s.clone() });
        let key = format!("{:?}{:?}{}", still, sources, self.registry.pinned());
        let ahead = current.as_ref().and_then(|s| self.jump.as_ref()?.at(s, now));
        if ahead.is_none() {
            self.jump = None;
        }
        let position = ahead.unwrap_or_else(|| current.as_ref().map_or(0.0, |s| s.at(now)));
        let expected = self.shown.position + if self.shown.playing { (now - self.shown.sampled) / 1000.0 } else { 0.0 };
        if key == self.shown.key && (position - expected).abs() <= 0.4 {
            return;
        }
        self.shown = Shown { key, position, playing: current.as_ref().is_some_and(|s| s.playing), sampled: now, revision: self.shown.revision + 1 };
        if current.is_none() && self.dock.player() {
            self.dock.fold();
        }
        self.publish();
    }
    fn media(&self) -> Value {
        let row = |s: &Source| {
            let (volume, muted) = s.volume.unwrap_or((1.0, false));
            json!({
                "id": s.id, "generation": "0", "title": s.title, "artist": s.artist, "album": s.album, "source": s.name,
                "artwork": s.artwork, "playing": self.shown.playing, "duration": s.duration, "position": self.shown.position,
                "volume": volume, "muted": muted, "capabilities": s.capabilities,
            })
        };
        let current = self.registry.current();
        let playing = current.map(|s| {
            let mut value = row(s);
            value["sourceHost"] = if s.host.is_empty() { format!("{:016x}.app", crate::util::fnv(s.app.as_bytes())).into() } else { s.host.clone().into() };
            value["pinned"] = self.registry.pinned().into();
            // Keep the lyrics card open through ads from known music players, even without an
            // artist.
            value["lyrics"] = (s.lyrics() || apps::service(&s.app).is_some()).into();
            value
        });
        let sources: Vec<Value> = self.registry.list().iter().map(|s| json!({"id": s.id, "title": s.title, "source": s.name})).collect();
        let mut labels = words::media().clone();
        // Leave the empty dock without a start prompt.
        labels["start"] = "".into();
        json!({
            "current": current.map(row), "nowPlaying": playing, "sources": sources, "shortcut": "Ctrl + Alt + M",
            "language": words::language(), "labels": labels, "revision": self.shown.revision, "sampledAt": self.shown.sampled,
        })
    }
    /// Ignore transport commands for a source that is no longer displayed.
    fn act(&mut self, id: &Value, action: &str, value: &Value) -> bool {
        let Some(source) = self.registry.current().filter(|s| *id == s.id) else { return false };
        let action = if action == "toggle" { if source.playing { "pause" } else { "play" } } else { action };
        let value = value.as_f64().filter(|v| v.is_finite());
        if !source.can(action) || matches!(action, "seek" | "volume") && value.is_none() {
            return false;
        }
        if let Some(media) = &self.media {
            media.send(Command::Act { id: source.id.clone(), action: action.to_owned(), value });
        }
        let jump = value.filter(|_| action == "seek").map(|to| Jump::new(source, to.clamp(0.0, 0f64.max(source.duration - 0.25)), self.jump.take(), now_ms()));
        if matches!(action, "next" | "previous") {
            self.registry.skipped(ticks());
        }
        if jump.is_some() {
            self.jump = jump;
            self.sampled();
        }
        true
    }
    fn choose(&mut self, anchor: Option<Point>) {
        let rows: Vec<(String, String)> = self.registry.list().iter().map(|s| (s.id.clone(), format!("{} — {}", s.title, s.name))).collect();
        let Some(current) = self.registry.current().map(|s| s.id.clone()) else { return };
        let keep = words::media()["keep"].as_str().unwrap_or_default();
        let at = anchor.map(|a| self.surface.physical(a.x, a.y)).unwrap_or_else(crate::surface::cursor);
        match tray::sources(self.surface.hwnd, at, &rows, &current, keep, self.registry.pinned()) {
            Some(tray::Pick::Source(index)) => self.registry.select(&rows[index].0),
            Some(tray::Pick::Keep) => self.registry.pin(!self.registry.pinned()),
            None => return,
        }
        self.sampled();
    }
    fn bring(&self) {
        if let Some(source) = self.registry.current() {
            apps::toggle(source, self.surface.front());
        }
    }
    fn intent(&mut self, press: Press) {
        if self.card && press == Press::Secondary && !self.settings.media {
            self.open_card(false);
            return;
        }
        let intent = self.dock.intent(press);
        if matches!(intent, Intent::Fold | Intent::Player) {
            self.resume = None;
        }
        match intent {
            Intent::Fold => self.dock.fold(),
            Intent::Player => {
                if self.card {
                    self.open_card(false);
                }
                self.dock.select(Mode::Media, true);
            }
            Intent::Dictate => {
                self.let_go();
                self.step_aside();
                if self.dock.mode != Some(Mode::Dictation) {
                    self.dock.select(Mode::Dictation, false);
                }
                self.voice.toggle(&self.settings);
                self.spoken();
                return;
            }
            Intent::Nothing => return,
        }
        self.publish();
    }

    fn preferences(&self) -> Value {
        let awake = self.settings.media || self.settings.dictation || self.settings.interactions;
        json!({
            // Hide the lyrics widget during dictation without discarding its open state.
            "companion": true, "widget": self.lyrics && (self.voice.state == Voice::Idle || self.dock.player()), "lyrics": true, "asides": self.settings.interactions, "genreLookup": self.settings.genre_lookup,
            "sassiness": if awake { self.settings.sassiness } else { 0 },
        })
    }
    fn publish(&mut self) {
        if !self.ready || self.displays.is_empty() {
            return;
        }
        let covered = watch::covered();
        if self.carry.is_some_and(|epoch| epoch != self.dock.epoch || !self.can_carry()) {
            self.drop_carry(true);
            self.apply();
        }
        if !self.dock.player() {
            self.let_go();
        }
        if self.epoch != self.dock.epoch {
            self.epoch = self.dock.epoch;
            // Keep intercepting clicks until the page reports its new hit area or the timer
            // expires.
            self.timer(SETTLE, 400);
        }
        if let Some(media) = &self.media {
            media.watch(self.dock.player() && !covered);
        }
        let power = watch::power();
        let preferences = self.preferences();
        let sassiness = preferences["sassiness"].as_u64().unwrap_or(0);
        let playing = self.settings.media && self.shown.playing;
        let quiet = sassiness >= 25 && !covered && !power.saver && !self.dock.expanded() && !self.card && self.carry.is_none()
            && self.voice.state == Voice::Idle && !playing;
        let nest = self.nest.set(quiet, chance());
        if let Some(wait) = self.nest.timer() {
            self.timer(NEST, wait);
        }
        let expanded = self.dock.expanded();
        let layout = self.locate().layout;
        let chosen = keys::chosen(&self.settings);
        self.surface.send("desktop-dock-state", json!({
            "mode": if self.dock.mode == Some(Mode::Media) { "media" } else { "dictation" },
            "epoch": self.dock.epoch,
            "enabled": {"media": self.settings.media, "dictation": self.settings.dictation},
            "expanded": expanded,
            "media": self.media(),
            "dictation": self.voice.view(expanded, &self.settings.shortcut.name()),
            "layout": layout, "preferences": preferences, "fullscreen": covered,
            "power": {"saver": power.saver, "drowsy": power.drowsy}, "nest": nest,
            "card": {
                "open": self.card && !covered, "refused": self.refused, "words": words::all(),
                "media": self.settings.media, "dictation": self.settings.dictation, "interactions": self.settings.interactions, "genreLookup": self.settings.genre_lookup,
                "sassiness": self.settings.sassiness, "provider": chosen,
                "shortcut": self.settings.shortcut.name(), "listening": self.listening, "taken": self.settings.dictation && !self.listening && !self.keys[0], "local": self.card && model(),
                "saved": match chosen { Provider::Local => false, Provider::OpenAi => self.settings.openai.is_some(), Provider::Deepgram => self.settings.deepgram.is_some() },
            },
        }));
    }
    fn failed(&mut self, kind: i32) {
        // The WebView renderer is kind 1. WebView2 handles failures in helper processes.
        if kind > 1 {
            return;
        }
        self.crashes.retain(|at| at.elapsed().as_secs() < 60);
        self.crashes.push(Instant::now());
        self.ready = false;
        self.surface.solid(false);
        if kind == 1 && self.crashes.len() < 4 {
            self.surface.reload();
        } else {
            tray::restart();
        }
    }
    fn page(&mut self, message: &Value) {
        if let Some(id) = message["id"].as_u64() {
            if let Some(answer) = self.asked(message["invoke"].as_str().unwrap_or_default(), id, &message["args"]) {
                self.surface.reply(id, answer);
            }
            return;
        }
        let data = &message["data"];
        match message["send"].as_str().unwrap_or_default() {
            "dock-ready" => {
                self.ready = true;
                self.epoch = u32::MAX;
                self.surface.solid(false);
                self.publish();
                self.surface.show(true);
            }
            "desktop-dock-action" => self.touched(data),
            "media-dock-action" => match data["action"].as_str().unwrap_or_default() {
                "sources" => self.choose(None),
                "refresh" => self.publish(),
                action => drop(self.act(&data["id"], action, &data["value"])),
            },
            "dictation-dock-action" if self.settings.dictation => {
                match data.as_str().unwrap_or_default() {
                    "toggle" => drop(self.voice.toggle(&self.settings)),
                    "cancel" => self.voice.cancel(),
                    "copy" => self.voice.copy(self.surface.hwnd),
                    _ => return,
                }
                self.spoken();
            }
            "open-settings" => self.open_card(!self.card),
            "close-settings" => self.open_card(false),
            "configure" => self.configure(data),
            "open-player" => self.bring(),
            "listen" if self.dock.player() && !self.card => self.surface.activate(true),
            _ => {}
        }
    }
    fn touched(&mut self, data: &Value) {
        let action = data["action"].as_str().unwrap_or_default();
        let behind = u64::from(self.dock.epoch).checked_sub(data["epoch"].as_u64().unwrap_or_default());
        // A second click can arrive before the page receives the epoch change from the first.
        let click = matches!(action, "primary" | "switch");
        if behind != Some(0) && !(click && behind == Some(1)) {
            return;
        }
        let yes = data["value"] == true;
        if matches!(action, "pointer" | "hover") {
            self.timer(SETTLE, 0);
        }
        match action {
            "carry" => self.carried(&data["value"]),
            "primary" => self.intent(Press::Primary),
            "switch" => self.intent(Press::Secondary),
            "fold" if self.dock.player() => {
                self.dock.fold();
                self.publish();
            }
            "pointer" => self.surface.solid(yes),
            "hover" => {
                self.surface.solid(yes || data["interactive"] == true);
                self.dock.hover(yes);
                if self.dock.mode == Some(Mode::Dictation) && matches!(self.voice.state, Voice::Idle | Voice::Recovery) {
                    self.publish();
                }
            }
            _ => {}
        }
    }
    /// Return `None` when the reply has already been sent or a worker will send it later.
    fn asked(&mut self, name: &str, id: u64, args: &Value) -> Option<Value> {
        if name.starts_with("genre-") && !self.settings.genre_lookup {
            return Some(Value::Null);
        }
        let shelf = |name: &str| if name.starts_with("genre") { "genres" } else { "lyrics" };
        let first = &args[0];
        Some(match name {
            "moonie-set" => {
                if let Some(value) = first["widget"].as_bool() {
                    self.lyrics = value && self.settings.media;
                }
                self.publish();
                json!({"ok": true, "settings": self.preferences()})
            }
            "now-playing-action" => {
                let done = self.dock.player() && self.act(&first["id"], first["action"].as_str().unwrap_or_default(), &first["value"]);
                done.into()
            }
            "now-playing-sources" => {
                self.surface.reply(id, true.into());
                self.choose(first["x"].as_f64().zip(first["y"].as_f64()).map(|(x, y)| Point { x, y }));
                return None;
            }
            "now-playing-pin" => {
                if self.registry.current().is_some_and(|s| args[1]["id"] == s.id) {
                    self.registry.pin(*first == true);
                    self.sampled();
                }
                true.into()
            }
            // Use native session metadata only if the requested source is still selected.
            "lyrics-track" => self.registry.current().filter(|s| first["id"] == s.id && s.lyrics()).map_or(Value::Null, |s| {
                json!({"title": s.title, "artist": s.artist, "album": s.album, "duration": s.duration})
            }),
            "genre-track" => self.registry.current().filter(|s| first["id"] == s.id && s.song() && s.playing).map_or(Value::Null, |s| {
                json!({"title": s.title, "artist": s.artist, "duration": s.duration, "loose": apps::service(&s.app).is_some()})
            }),
            "lyrics-cached" | "genre-cached" => first.as_str().and_then(|key| net::cached(shelf(name), key)).map_or(Value::Null, Value::from),
            "lyrics-keep" | "genre-keep" => {
                if let Some((key, value)) = first.as_str().zip(args[1].as_str()) {
                    net::keep(shelf(name), key, value);
                }
                true.into()
            }
            "lyrics-http" | "genre-http" => {
                let Some(path) = first.as_str().map(str::to_owned) else { return Some(Value::Null) };
                let ask = if name == "genre-http" { net::genre } else { net::lyrics };
                let _ = std::thread::Builder::new().name("lookup".into()).spawn(move || {
                    let reply = ask(&path).map_or(Value::Null, |(status, body, retry)| json!({"status": status, "body": body, "retryAfterMs": retry}));
                    post(Event::Reply(id, reply));
                });
                return None;
            }
            "moonie-site-icon" => {
                let host = first.as_str().unwrap_or_default().to_owned();
                let app = self.registry.list().into_iter().find(|s| s.host == host || s.host.is_empty() && host == format!("{:016x}.app", crate::util::fnv(s.app.as_bytes())));
                let Some(app) = app.map(|s| s.app.clone()) else { return Some(Value::Null) };
                let _ = std::thread::Builder::new().name("icon".into()).spawn(move || {
                    let icon = apps::badge(&app, &host).map_or(Value::Null, Value::from);
                    post(Event::Reply(id, icon));
                });
                return None;
            }
            _ => Value::Null,
        })
    }
}
/// Returns a value in [0, 1) for the nest timer.
fn chance() -> f64 {
    (now_ms() * 7.0) % 1000.0 / 1000.0
}
