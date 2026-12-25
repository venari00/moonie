//! Coordinates capture, insertion and recovery for a dictation session.
use crate::{
    app::{self, Event},
    dictation::{Provider, Service, keys},
    insert::{self, Outcome, Target},
    model::Voice,
    store::Settings,
    words::{dictation as word, own},
};
use serde_json::{Value, json};
use std::sync::{Arc, mpsc::{Sender, channel}};
use windows::Win32::{Foundation::HWND, System::Com::*};

pub struct Dictation {
    service: Service,
    id: u64,
    pub state: Voice,
    /// Feedback code sent to the companion when the dictation state changes.
    feedback: &'static str,
    pub revision: u32,
    error: &'static str,
    /// `None` if no clipboard write was attempted; otherwise the result of the last write.
    copied: Option<bool>,
    pub held: bool,
    preview: String,
    /// Sends finished text to the thread that captured the target field.
    field: Option<Sender<String>>,
    /// Transcript retained for recovery.
    kept: String,
    provider: Provider,
    /// The recorder has not sent its end event.
    open: bool,
    again: bool,
}
impl Dictation {
    pub fn new() -> Self {
        Self {
            service: Service::new(Arc::new(|event| app::post(Event::Voice(event)))),
            id: 0, state: Voice::Idle, feedback: "idle", revision: 0, error: "", copied: None, held: false,
            preview: String::new(), field: None, kept: String::new(), provider: Provider::Local, open: false, again: false,
        }
    }
    fn set(&mut self, state: Voice, feedback: &'static str) {
        self.state = state;
        self.feedback = feedback;
        self.revision += 1;
        self.preview.clear();
        self.held &= state.busy();
    }
    fn fail(&mut self, error: &'static str) {
        self.field = None;
        self.error = error;
        self.set(Voice::Error, "error");
    }
    /// Returns true only when this press starts dictation.
    pub fn toggle(&mut self, settings: &Settings) -> bool {
        match self.state {
            Voice::Arming | Voice::Processing => false,
            Voice::Recording => {
                self.stop();
                false
            }
            _ => {
                self.provider = keys::chosen(settings);
                self.id += 1;
                self.set(Voice::Arming, "arming");
                let id = self.id;
                let (tx, rx) = channel::<String>();
                self.field = Some(tx);
                let _ = std::thread::Builder::new().name("field".into()).spawn(move || unsafe {
                    let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                    // Capture the field off the recording thread. If there is no target, preserve
                    // the transcript for manual paste.
                    let target = Target::capture();
                    // Cancellation drops the sender without sending a transcript.
                    if let Ok(mut text) = rx.recv() {
                        let outcome = match &target {
                            Err(_) => Outcome::Refused("no-field"),
                            Ok(target) => {
                                text = insert::join(&text, &target.context);
                                target.insert(&text)
                            }
                        };
                        let outcome = match outcome {
                            Outcome::Inserted => "inserted",
                            Outcome::Refused(_) => "refused",
                            Outcome::Uncertain => "uncertain",
                        };
                        app::post(Event::Voice(json!({"event":"placed","id":id,"outcome":outcome,"text":text})));
                    }
                    drop(target);
                    CoUninitialize();
                });
                if self.open {
                    self.again = true;
                } else {
                    self.listen(settings);
                }
                true
            }
        }
    }
    pub fn stop(&mut self) {
        if self.state == Voice::Recording {
            self.set(Voice::Processing, "processing");
            self.service.stop(self.id);
        }
    }
    /// Cancel before handoff to the insertion worker. Input already sent cannot be recalled.
    pub fn cancel(&mut self) {
        if self.state.busy() {
            if self.field.take().is_some() {
                self.service.cancel(self.id);
                self.set(Voice::Idle, "canceled");
            }
        } else if self.state != Voice::Idle {
            self.set(Voice::Idle, "idle");
        }
    }
    pub fn copy(&mut self, window: HWND) {
        if self.state == Voice::Recovery {
            self.copied = Some(insert::copy(window, &self.kept));
            self.revision += 1;
        }
    }
    /// Dismiss recovery automatically only after a successful clipboard write.
    pub fn safe(&self) -> bool {
        self.copied == Some(true)
    }
    pub fn dismiss(&mut self) {
        if !self.state.busy() {
            self.set(Voice::Idle, "idle");
        }
    }
    fn listen(&mut self, settings: &Settings) {
        match keys::open(settings, self.provider) {
            Ok(key) => {
                self.open = true;
                self.service.start(self.id, self.provider, key);
            }
            Err(code) => self.fail(problem(code)),
        }
    }
    pub fn event(&mut self, event: &Value, settings: &Settings, window: HWND) {
        if event["event"] == "end" {
            self.open = false;
            if std::mem::take(&mut self.again) && self.state == Voice::Arming {
                self.listen(settings);
                return;
            }
        }
        if event["id"].as_u64() != Some(self.id) {
            return;
        }
        match event["event"].as_str().unwrap_or_default() {
            "listening" if self.state == Voice::Arming => self.set(Voice::Recording, "recording"),
            "preview" if self.state == Voice::Recording => {
                let text = event["text"].as_str().unwrap_or_default();
                self.preview = text.chars().skip(text.chars().count().saturating_sub(300)).collect();
            }
            "final" if self.state.busy() => {
                let text = event["text"].as_str().unwrap_or_default();
                let field = self.field.take();
                if text.is_empty() {
                    self.set(Voice::Idle, "empty");
                } else if let Some(field) = field {
                    if self.state != Voice::Processing {
                        self.set(Voice::Processing, "processing");
                    }
                    if field.send(text.to_owned()).is_err() {
                        self.keep(text, Some(window));
                    }
                }
            }
            "recovery" => {
                let words: Vec<&str> = event["phrases"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
                self.field = None;
                self.keep(&words.join(" "), Some(window));
            }
            "placed" => match event["outcome"].as_str() {
                Some("inserted") => self.set(Voice::Idle, "inserted"),
                // No input was sent in this case, so copying for manual paste cannot duplicate
                // text.
                Some("refused") => self.keep(event["text"].as_str().unwrap_or_default().trim(), Some(window)),
                _ => self.keep(event["text"].as_str().unwrap_or_default().trim(), None),
            },
            "end" => match event["code"].as_str() {
                Some(code) if self.state.busy() && self.field.is_some() => self.fail(problem(code)),
                None if self.state.busy() && self.field.is_some() => {
                    self.field = None;
                    self.set(Voice::Idle, "empty");
                }
                _ => {}
            },
            _ => {}
        }
    }
    fn keep(&mut self, text: &str, copy: Option<HWND>) {
        self.kept = text.to_owned();
        self.copied = copy.map(|window| insert::copy(window, text));
        self.set(Voice::Recovery, "recovery");
    }
    /// Build the `dictation` payload for the dock.
    pub fn view(&self, expanded: bool, talk: &str) -> Value {
        let recovery = self.state == Voice::Recovery;
        let label = match self.state {
            Voice::Recovery if self.copied == Some(true) => word("copied"),
            Voice::Error if !self.error.is_empty() => self.error,
            state => word(state.name()),
        };
        let shortcut = match self.copied {
            Some(true) if recovery => word("copied"),
            _ if recovery => word("copyHint"),
            _ if self.held && self.state == Voice::Recording => word("release"),
            _ => talk,
        };
        json!({
            "state": self.state.name(), "expanded": expanded, "language": crate::words::language().split('-').next(),
            "motion": "smooth", "feedback": self.feedback, "revision": self.revision, "visible": true,
            "actionLabel": word("idle"), "label": label, "cancel": word("cancel"), "copy": word("copy"), "next": word("next"),
            "retryable": false, "preview": self.preview, "shortcut": shortcut,
        })
    }
}
fn problem(code: &str) -> &'static str {
    own(match code {
        "key" => "error-key",
        "missing" => "error-missing",
        "model" => "error-model",
        "quota" => "error-quota",
        "network" | "timeout" => "error-network",
        "microphone" | "device" | "no-input" | "stalled" => "error-microphone",
        _ => return word("error"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(state: Voice) -> (Dictation, std::sync::mpsc::Receiver<String>) {
        let mut voice = Dictation::new();
        let (tx, rx) = channel();
        voice.id = 4;
        voice.field = Some(tx);
        voice.state = state;
        (voice, rx)
    }
    fn tell(voice: &mut Dictation, event: Value) {
        voice.event(&event, &Settings::default(), HWND::default());
    }
    #[test]
    fn words_reach_the_field_once() {
        let (mut voice, rx) = at(Voice::Arming);
        tell(&mut voice, json!({"event":"listening","id":4}));
        tell(&mut voice, json!({"event":"preview","id":4,"text":"Hel"}));
        assert_eq!((voice.state, voice.view(false, "")["preview"].as_str()), (Voice::Recording, Some("Hel")));
        tell(&mut voice, json!({"event":"final","id":3,"text":"Old."}));
        tell(&mut voice, json!({"event":"final","id":4,"text":"Hello."}));
        tell(&mut voice, json!({"event":"final","id":4,"text":"Hello."}));
        assert_eq!(rx.try_iter().collect::<Vec<_>>(), ["Hello."]);
        // The recorder can finish before insertion does.
        tell(&mut voice, json!({"event":"end","id":4,"code":null}));
        assert_eq!(voice.state, Voice::Processing);
        voice.cancel();
        assert_eq!(voice.state, Voice::Processing, "a text already sent is not cancelled");
        tell(&mut voice, json!({"event":"placed","id":4,"outcome":"inserted"}));
        assert_eq!((voice.state, voice.view(false, "")["feedback"].as_str()), (Voice::Idle, Some("inserted")));
    }
    #[test]
    fn nothing_is_lost_when_it_goes_wrong() {
        let (mut voice, _rx) = at(Voice::Processing);
        tell(&mut voice, json!({"event":"recovery","id":4,"phrases":["Half a","sentence"]}));
        tell(&mut voice, json!({"event":"end","id":4,"code":"network"}));
        assert_eq!((voice.state, voice.kept.as_str()), (Voice::Recovery, "Half a sentence"));
        let (mut voice, _rx) = at(Voice::Recording);
        tell(&mut voice, json!({"event":"end","id":4,"code":"key"}));
        assert_eq!((voice.state, voice.error), (Voice::Error, own("error-key")));
        let (mut voice, rx) = at(Voice::Recording);
        voice.cancel();
        tell(&mut voice, json!({"event":"end","id":4,"code":"cancel"}));
        assert_eq!((voice.state, rx.recv().is_err()), (Voice::Idle, true));
        let (mut voice, _rx) = at(Voice::Processing);
        tell(&mut voice, json!({"event":"end","id":4,"code":null}));
        assert_eq!(voice.view(false, "")["feedback"], "empty");
    }
}
