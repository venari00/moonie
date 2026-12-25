//! Use Spanish or Russian strings when selected in Windows; otherwise use US English.
use serde_json::Value;
use std::sync::OnceLock;
use windows::Win32::Globalization::GetUserDefaultUILanguage;

struct Words {
    language: &'static str,
    own: Value,
    media: Value,
    dictation: Value,
}
fn words() -> &'static Words {
    static WORDS: OnceLock<Words> = OnceLock::new();
    WORDS.get_or_init(|| {
        let language = match unsafe { GetUserDefaultUILanguage() } & 0x3FF {
            0x0A => "es-ES",
            0x19 => "ru-RU",
            _ => "en-US",
        };
        let pick = |text: &str| serde_json::from_str::<Value>(text).map(|mut all| all[language].take()).unwrap_or_default();
        Words {
            language,
            own: pick(include_str!("../ui/host/strings.json")),
            media: pick(include_str!("../ui/companion/src/i18n/features/browser/mediaDock.json")),
            dictation: pick(include_str!("../ui/companion/src/i18n/features/dictation/dock.json")),
        }
    })
}
pub fn language() -> &'static str {
    words().language
}
pub fn own(key: &str) -> &'static str {
    words().own[key].as_str().unwrap_or_default()
}
pub fn all() -> &'static Value {
    &words().own
}
pub fn media() -> &'static Value {
    &words().media
}
pub fn dictation(key: &str) -> &'static str {
    words().dictation[key].as_str().unwrap_or_default()
}
