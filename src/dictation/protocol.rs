//! Provider message formats. `ordered` matches OpenAI results to their turns.
use super::VoiceResult;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};

pub(super) const LIVE: &str = "gpt-live-transcribe";
pub(super) fn configure() -> Value {
    json!({"type":"session.update","session":{"type":"transcription","audio":{"input":{
        "format":{"type":"audio/pcm","rate":24000},"transcription":{"model":LIVE,"delay":"minimal"},
        "turn_detection":null
    }}}})
}
pub(super) fn append(bytes: &[u8]) -> Value {
    json!({"type":"input_audio_buffer.append","audio":STANDARD.encode(bytes)})
}
#[derive(Debug, PartialEq)]
pub(super) enum Response {
    Ignore,
    Preview(String),
    Done(String),
}

fn string<'a>(event: &'a Value, key: &str) -> VoiceResult<&'a str> {
    event[key].as_str().ok_or("protocol")
}
pub(super) fn failure(msg: &Value) -> &'static str {
    match msg["error"]["code"].as_str() {
        Some("invalid_api_key" | "invalid_authentication") => "key",
        Some("insufficient_quota" | "rate_limit_exceeded") => "quota",
        _ => "provider",
    }
}

#[derive(Default)]
pub(super) struct DeepgramTurn {
    text: String,
    /// Final segments plus the latest interim transcript.
    heard: String,
    pending: bool,
}
impl DeepgramTurn {
    /// Last preview available for recovery after a disconnect.
    pub fn heard(&self) -> &str {
        &self.heard
    }
    pub fn finish(&mut self) {
        self.pending = true;
    }
    pub fn event(&mut self, msg: &Value) -> VoiceResult<Response> {
        let kind = string(msg, "type")?;
        if matches!(kind, "error" | "Error") {
            return Err(failure(msg));
        }
        match kind {
            "Results" => {
                let words = string(&msg["channel"]["alternatives"][0], "transcript")?.trim();
                let mut next = self.text.clone();
                if !next.is_empty() && !words.is_empty() {
                    next.push(' ');
                }
                next.push_str(words);
                if next.len() > 32768 {
                    return Err("length");
                }
                if msg["is_final"] == true {
                    self.text.clone_from(&next);
                }
                self.heard.clone_from(&next);
                Ok(Response::Preview(next))
            }
            "Metadata" if self.pending => {
                self.heard.clear();
                Ok(Response::Done(std::mem::take(&mut self.text)))
            },
            _ => Ok(Response::Ignore),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_segments_survive_changed_interim_without_duplication() {
        let mut t = DeepgramTurn::default();
        let event = |text: &str, finalized: bool| json!({"type":"Results","is_final":finalized,"channel":{"alternatives":[{"transcript":text}]}});
        t.event(&event("First", true)).unwrap();
        t.event(&event("scent", false)).unwrap();
        assert_eq!(
            t.event(&event("sentence.", true)),
            Ok(Response::Preview("First sentence.".into()))
        );
        t.finish();
        assert_eq!(
            t.event(&json!({"type":"Metadata"})),
            Ok(Response::Done("First sentence.".into()))
        );
    }
}
