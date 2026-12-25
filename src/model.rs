//! Tracks which service owns the dock and whether its panel is open.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Media,
    Dictation,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Voice {
    #[default]
    Idle,
    Arming,
    Recording,
    Processing,
    Recovery,
    Error,
}
impl Voice {
    pub fn busy(self) -> bool {
        matches!(self, Self::Arming | Self::Recording | Self::Processing)
    }
    pub fn name(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Arming => "arming",
            Self::Recording => "recording",
            Self::Processing => "processing",
            Self::Recovery => "recovery",
            Self::Error => "error",
        }
    }
}
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Press {
    Primary,
    Secondary,
    Shortcut,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Intent {
    Nothing,
    Dictate,
    Fold,
    Player,
}
#[derive(Default)]
pub struct Dock {
    pub media: bool,
    pub dictation: bool,
    /// `None` when both services are off.
    pub mode: Option<Mode>,
    pub epoch: u32,
    pub voice: Voice,
    hovered: bool,
    open: bool,
}
impl Dock {
    fn enabled(&self, mode: Mode) -> bool {
        if mode == Mode::Media { self.media } else { self.dictation }
    }
    pub fn select(&mut self, mode: Mode, expand: bool) {
        if !self.enabled(mode) {
            return;
        }
        if self.mode != Some(mode) {
            self.mode = Some(mode);
            self.epoch += 1;
            self.hovered = false;
            if mode == Mode::Media {
                self.open = true;
            }
        } else if mode == Mode::Dictation {
            self.hovered = false;
            self.epoch += 1;
        }
        if mode == Mode::Media && expand {
            self.open = true;
        }
    }
    pub fn enable(&mut self, mode: Mode, value: bool) {
        match mode {
            Mode::Media => self.media = value,
            Mode::Dictation => self.dictation = value,
        }
        let before = self.mode;
        if self.mode.is_none() && value {
            self.mode = Some(mode);
            self.epoch += 1;
            self.hovered = false;
        }
        if self.mode == Some(mode) && !value {
            self.mode = None;
            self.hovered = false;
            self.epoch += 1;
            self.select(if mode == Mode::Media { Mode::Dictation } else { Mode::Media }, false);
        }
        // Enabling a service does not open its player.
        if before != self.mode && self.mode == Some(Mode::Media) {
            self.fold();
        }
    }
    pub fn voice(&mut self, state: Voice) {
        let previous = std::mem::replace(&mut self.voice, state);
        if self.dictation && state != Voice::Idle && previous != state {
            self.select(Mode::Dictation, false);
        }
    }
    pub fn fold(&mut self) {
        self.open = false;
        if self.dictation && self.mode == Some(Mode::Media) {
            self.select(Mode::Dictation, false);
        }
    }
    pub fn hover(&mut self, value: bool) {
        self.hovered = value;
    }
    pub fn expanded(&self) -> bool {
        match self.mode {
            Some(Mode::Media) => self.open,
            Some(Mode::Dictation) => self.hovered || self.voice != Voice::Idle,
            None => false,
        }
    }
    pub fn player(&self) -> bool {
        self.mode == Some(Mode::Media) && self.open
    }
    pub fn intent(&self, press: Press) -> Intent {
        if self.mode.is_none() {
            return Intent::Nothing;
        }
        if press == Press::Primary && self.dictation {
            return if matches!(self.voice, Voice::Processing | Voice::Arming) { Intent::Nothing } else { Intent::Dictate };
        }
        if !self.media {
            return Intent::Nothing;
        }
        if self.player() {
            return Intent::Fold;
        }
        if self.dictation && press == Press::Secondary && self.voice.busy() {
            return Intent::Nothing;
        }
        Intent::Player
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn player_opens_folds_and_yields_to_dictation() {
        let mut dock = Dock::default();
        assert_eq!(dock.intent(Press::Primary), Intent::Nothing);
        dock.enable(Mode::Media, true);
        assert!(!dock.expanded(), "a service never opens itself");
        assert_eq!(dock.intent(Press::Primary), Intent::Player);
        dock.select(Mode::Media, true);
        assert!(dock.player());
        assert_eq!(dock.intent(Press::Secondary), Intent::Fold);
        dock.enable(Mode::Dictation, true);
        assert_eq!(dock.intent(Press::Primary), Intent::Dictate);
        let epoch = dock.epoch;
        dock.voice(Voice::Arming);
        assert_eq!(dock.mode, Some(Mode::Dictation));
        assert!(dock.epoch > epoch && dock.expanded());
        assert_eq!(dock.intent(Press::Primary), Intent::Nothing);
        dock.voice(Voice::Recording);
        assert_eq!(dock.intent(Press::Primary), Intent::Dictate);
        assert_eq!(dock.intent(Press::Secondary), Intent::Nothing);
        dock.voice(Voice::Idle);
        dock.enable(Mode::Dictation, false);
        assert_eq!(dock.mode, Some(Mode::Media));
        assert!(!dock.expanded());
        dock.enable(Mode::Media, false);
        assert_eq!(dock.mode, None);
        assert_eq!(dock.intent(Press::Secondary), Intent::Nothing);
    }
}
