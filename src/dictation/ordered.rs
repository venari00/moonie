//! OpenAI can finalize turns out of order. Keep sending audio, but wait for the committed turn's
//! ID before committing another turn.
use super::{Output, VoiceResult, protocol::failure};
use serde_json::Value;
use std::{
    collections::{HashSet, VecDeque},
    time::Duration,
};
use tokio::time::Instant;

#[derive(Default)]
struct Item {
    id: Option<String>,
    preview: String,
    result: Option<String>,
}
struct Commit {
    item: Item,
    more: bool,
    acknowledged: bool,
    deadline: Instant,
}
#[derive(Default)]
pub(super) struct Ordered {
    input: Item,
    pending: VecDeque<Commit>,
    delivered: HashSet<String>,
    previous: Option<String>,
}
impl Ordered {
    pub fn can_commit(&self) -> bool {
        self.pending.len() < 4 && self.pending.iter().all(|p| p.acknowledged)
    }
    pub fn deadline(&self) -> Instant {
        self.pending
            .front()
            .map(|p| p.deadline)
            .unwrap_or_else(|| Instant::now() + Duration::from_secs(100))
    }
    pub fn commit(&mut self, spoken: bool, more: bool) -> VoiceResult<()> {
        if !self.can_commit() {
            return Err("protocol");
        }
        let mut item = std::mem::take(&mut self.input);
        if !spoken {
            if item.id.is_some() {
                return Err("protocol");
            }
            item.result = Some(String::new());
        }
        self.pending.push_back(Commit {
            item,
            more,
            acknowledged: !spoken,
            deadline: Instant::now() + Duration::from_secs(6),
        });
        Ok(())
    }
    pub fn event(&mut self, msg: &Value, out: &mut Output) -> VoiceResult<()> {
        let kind = msg["type"].as_str().ok_or("protocol")?;
        match kind {
            "error" | "conversation.item.input_audio_transcription.failed" => {
                return Err(failure(msg));
            }
            "input_audio_buffer.committed"
            | "conversation.item.input_audio_transcription.completed"
            | "conversation.item.input_audio_transcription.delta" => {}
            _ => return Ok(()),
        }
        let id = msg["item_id"]
            .as_str()
            .filter(|s| !s.is_empty() && s.len() <= 256)
            .ok_or("protocol")?;
        if self.delivered.contains(id) {
            return Ok(());
        }
        if kind == "input_audio_buffer.committed" {
            if self
                .pending
                .iter()
                .any(|c| c.acknowledged && c.item.id.as_deref() == Some(id))
            {
                return Ok(());
            }
            let c = self
                .pending
                .back_mut()
                .filter(|c| !c.acknowledged)
                .ok_or("protocol")?;
            if c.item.id.as_deref().is_some_and(|s| s != id)
                || msg["previous_item_id"]
                    .as_str()
                    .is_some_and(|s| self.previous.as_deref().is_some_and(|prev| prev != s))
            {
                return Err("protocol");
            }
            self.previous = Some(id.to_owned());
            c.item.id = self.previous.clone();
            c.acknowledged = true;
            return Ok(());
        }
        let done = kind.ends_with(".completed");
        let index = self
            .pending
            .iter()
            .position(|p| p.item.id.as_deref() == Some(id))
            .or_else(|| {
                self.pending
                    .iter()
                    .position(|p| !p.acknowledged && p.item.id.is_none())
            });
        let oldest = index == Some(0) || self.pending.is_empty();
        let item = match index {
            Some(i) => &mut self.pending[i].item,
            None if done => return Err("protocol"),
            None => &mut self.input,
        };
        if item.id.as_deref().is_some_and(|s| s != id) {
            return Err("protocol");
        }
        if item.id.is_none() {
            item.id = Some(id.to_owned());
        }
        if item.result.is_some() {
            return Ok(());
        }
        if done {
            let text = msg["transcript"]
                .as_str()
                .filter(|s| s.len() <= 32768)
                .ok_or("protocol")?;
            item.result = Some(text.to_owned());
        } else {
            item.preview
                .push_str(msg["delta"].as_str().ok_or("protocol")?);
            if item.preview.len() > 32768 {
                return Err("length");
            }
            if oldest {
                out.preview(item.preview.clone())?;
            }
        }
        Ok(())
    }
    pub fn recover(&self, out: &Output) {
        let phrases: Vec<_> = self
            .pending
            .iter()
            .map(|p| &p.item)
            .chain(std::iter::once(&self.input))
            .map(|item| item.result.as_deref().unwrap_or(&item.preview))
            .filter(|text| !text.trim().is_empty() && text.len() <= 32768)
            .collect();
        out.recover(&phrases);
    }
    pub fn deliver(&mut self, out: &mut Output) -> VoiceResult<bool> {
        let mut advanced = false;
        while self
            .pending
            .front()
            .is_some_and(|p| p.acknowledged && p.item.result.is_some())
        {
            let c = self.pending.pop_front().unwrap();
            if let Some(id) = c.item.id {
                self.delivered.insert(id);
            }
            out.complete(c.item.result.unwrap(), c.more)?;
            if !c.more {
                return Ok(true);
            }
            advanced = true;
        }
        if advanced {
            let visible = self.pending.front().map_or(&self.input, |p| &p.item);
            if !visible.preview.is_empty() {
                out.preview(visible.preview.clone())?;
            }
        }
        Ok(false)
    }
}
