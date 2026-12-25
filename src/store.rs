//! Per-user settings, saved dock position and recent stop messages.
use crate::{display::Display, geometry::{Area, Point, Side, Sides, remap}};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{fs, io::Write, path::PathBuf};

pub fn folder() -> PathBuf {
    std::env::var_os("MOONIE_HOME").map_or_else(
        || PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("Moonie"),
        PathBuf::from,
    )
}
fn load<T: DeserializeOwned>(name: &str) -> Option<T> {
    let file = folder().join(name);
    (fs::metadata(&file).ok()?.len() < 65536).then(|| serde_json::from_slice(&fs::read(&file).ok()?).ok())?
}
/// Keep the latest 20 stop messages.
pub fn note(what: &str) {
    let file = folder().join("stopped.txt");
    let before = fs::read_to_string(&file).unwrap_or_default();
    let mut lines: Vec<&str> = before.lines().rev().take(19).collect();
    lines.reverse();
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let line = format!("{now} {} {}", env!("CARGO_PKG_VERSION"), what.replace('\n', " "));
    lines.push(&line);
    let _ = write("stopped.txt", lines.join("\n").as_bytes());
}
/// Flush a temporary file in the same directory before renaming it over the destination.
pub fn write(name: &str, bytes: &[u8]) -> std::io::Result<()> {
    let file = folder().join(name);
    let parent = file.parent().expect("a file in a folder");
    fs::create_dir_all(parent)?;
    let temporary = file.with_extension(format!("{}.tmp", std::process::id()));
    let mut out = fs::File::create(&temporary)?;
    out.write_all(bytes)?;
    out.sync_all()?;
    drop(out);
    fs::rename(&temporary, &file).inspect_err(|_| {
        let _ = fs::remove_file(&temporary);
    })
}
fn save<T: Serialize>(name: &str, value: &T) {
    if let Ok(text) = serde_json::to_vec_pretty(value) {
        let _ = write(name, &text);
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Local,
    OpenAi,
    Deepgram,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Shortcut {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub win: bool,
    /// Windows virtual-key code.
    pub key: u16,
}
impl Shortcut {
    /// Require a function key or a modifier other than Shift so ordinary typing is not
    /// intercepted.
    pub fn sound(self) -> bool {
        let modifier = matches!(self.key, 0x10..=0x12 | 0x5B | 0x5C | 0xA0..=0xA5);
        self.key > 7 && self.key < 0xFF && self.key != 0x1B && !modifier
            && (self.ctrl || self.alt || self.win || (0x70..=0x87).contains(&self.key))
    }
    pub fn name(self) -> String {
        use windows::Win32::UI::Input::KeyboardAndMouse::*;
        let key = match self.key {
            0x70..=0x87 => format!("F{}", self.key - 0x6F),
            0x30..=0x39 | 0x41..=0x5A => char::from(self.key as u8).to_string(),
            _ => unsafe {
                let scan = MapVirtualKeyW(self.key.into(), MAPVK_VK_TO_VSC_EX);
                let mut text = [0u16; 40];
                let n = GetKeyNameTextW(((scan & 0xFF) << 16 | u32::from(scan > 0xFF) << 24) as i32, &mut text).max(0) as usize;
                if n == 0 { format!("{:02X}", self.key) } else { String::from_utf16_lossy(&text[..n]) }
            },
        };
        [(self.ctrl, "Ctrl"), (self.alt, "Alt"), (self.shift, "Shift"), (self.win, "Win")].into_iter()
            .filter(|(on, _)| *on).map(|(_, name)| name).chain([key.as_str()]).collect::<Vec<_>>().join(" + ")
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub media: bool,
    /// Opt in to track metadata requests to Apple.
    pub genre_lookup: bool,
    pub dictation: bool,
    /// Enables written reactions independently of the companion's movement.
    pub interactions: bool,
    pub sassiness: u8,
    pub provider: Option<Provider>,
    pub shortcut: Shortcut,
    /// Provider key protected for the current Windows account.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub openai: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub deepgram: Option<String>,
}
impl Default for Settings {
    fn default() -> Self {
        Self { media: true, genre_lookup: false, dictation: false, interactions: false, sassiness: 55, provider: None, shortcut: Shortcut { alt: true, key: 0x44, ..Shortcut::default() }, openai: None, deepgram: None }
    }
}
const SETTINGS: &str = "settings.json";
const SPOT: &str = "spot.json";
impl Settings {
    pub fn load() -> Self {
        let mut value: Self = load(SETTINGS).unwrap_or_default();
        value.sassiness = value.sassiness.min(100);
        if !value.shortcut.sound() {
            value.shortcut = Self::default().shortcut;
        }
        value
    }
    pub fn save(&self) {
        save(SETTINGS, self);
    }
}

/// Dock position saved when a drag ends.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Spot {
    pub display: String,
    /// Use the physical display size to identify a renamed monitor and the work area to remap the
    /// anchor.
    pub size: (i32, i32),
    pub area: Area,
    pub at: Point,
    #[serde(default)]
    pub side: Side,
    #[serde(default)]
    pub drop: bool,
}
impl Spot {
    pub fn load(_displays: &[Display]) -> Option<Self> {
        load(SPOT)
    }
    pub fn save(&self) {
        save(SPOT, self);
    }
    pub fn new(display: &Display, at: Point, sides: Sides) -> Self {
        Self { display: display.id.clone(), size: (display.bounds.width, display.bounds.height), area: display.area(), at, side: sides.side, drop: sides.drop }
    }
    pub fn sides(&self) -> Sides {
        Sides { side: self.side, drop: self.drop }
    }
    /// Match the monitor ID, then a unique display size. Leave the saved position intact if
    /// neither matches.
    pub fn find(&self, displays: &[Display]) -> Option<(usize, Point)> {
        let on = displays.iter().position(|d| d.id == self.display).or_else(|| {
            let mut same = (0..displays.len()).filter(|i| (displays[*i].bounds.width, displays[*i].bounds.height) == self.size);
            same.next().filter(|_| same.next().is_none())
        })?;
        Some((on, remap(self.at, self.side, self.area, displays[on].area())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::Rect;
    fn display(id: &str, x: i32, width: i32, height: i32, scale: f64) -> Display {
        Display { id: id.into(), primary: x == 0, bounds: Rect { x, y: 0, width, height }, work: Rect { x, y: 0, width, height: height - (48.0 * scale) as i32 }, scale }
    }
    #[test]
    fn spot_follows_its_monitor() {
        let (big, small) = (display("big", 0, 2560, 1440, 1.0), display("small", 2560, 2560, 1600, 1.5));
        let spot = Spot::new(&small, Point { x: 105.0, y: 977.0 }, Sides { side: Side::Right, drop: false });
        assert_eq!(spot.find(&[big.clone(), small.clone()]), Some((1, Point { x: 105.0, y: 977.0 })));
        assert_eq!(spot.find(&[big.clone()]), None, "a missing monitor is waited for");
        // The monitor ID and taskbar height changed; the physical display size did not.
        let mut renamed = display("other", 0, 2560, 1600, 1.5);
        renamed.work.height -= 30;
        let (on, at) = spot.find(&[big, renamed.clone()]).unwrap();
        assert_eq!(on, 1);
        assert!((renamed.area().height - at.y - (small.area().height - 977.0)).abs() < 1e-6, "she keeps her distance to the floor");
    }
    #[test]
    fn defaults_and_unknown_fields() {
        let settings: Settings = serde_json::from_str(r#"{"later":1}"#).unwrap();
        assert_eq!(settings, Settings::default());
        assert!(settings.media && !settings.dictation && !settings.interactions && !settings.genre_lookup);
        let enabled: Settings = serde_json::from_str(r#"{"genre_lookup":true}"#).unwrap();
        assert!(enabled.genre_lookup);
        assert!(serde_json::from_str::<Settings>(&serde_json::to_string(&enabled).unwrap()).unwrap().genre_lookup);
    }
}
