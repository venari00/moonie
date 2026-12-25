use super::VoiceResult;
use serde_json::{Value, json};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::watch;

pub type Sink = Arc<dyn Fn(Value) + Send + Sync>;
pub(super) struct Output {
    pub id: u64,
    pub sink: Sink,
    pub cancel: watch::Receiver<bool>,
    seq: u32,
    last: Option<Instant>,
}
impl Output {
    pub fn new(id: u64, sink: Sink, cancel: watch::Receiver<bool>) -> Self {
        Self {
            id,
            sink,
            cancel,
            seq: 0,
            last: None,
        }
    }
    pub fn check(&self) -> VoiceResult<()> {
        if *self.cancel.borrow() {
            Err("cancel")
        } else {
            Ok(())
        }
    }
    pub fn preview(&mut self, text: String) -> VoiceResult<()> {
        self.check()?;
        if text.len() > 32_768 {
            return Err("length");
        }
        if text.trim().is_empty()
            || self
                .last
                .is_some_and(|t| t.elapsed() < Duration::from_millis(40))
        {
            return Ok(());
        }
        self.last = Some(Instant::now());
        (self.sink)(json!({"event":"preview","id":self.id,"seq":self.seq,"text":text}));
        Ok(())
    }
    // Recover buffered text after an earlier turn fails. Inserting it would leave a gap in the
    // transcript.
    pub fn recover(&self, phrases: &[&str]) {
        if !phrases.is_empty() && self.check().is_ok() {
            (self.sink)(json!({"event":"recovery","id":self.id,"seq":self.seq,"phrases":phrases}));
        }
    }
    pub fn complete(&mut self, text: String, more: bool) -> VoiceResult<()> {
        self.check()?;
        if text.len() > 32_768 {
            return Err("length");
        }
        (self.sink)(
            json!({"event":"final","id":self.id,"seq":self.seq,"text":text.trim(),"more":more}),
        );
        self.seq += 1;
        self.last = None;
        Ok(())
    }
}
