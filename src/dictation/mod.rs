//! Captures microphone audio and transcribes it locally or through either online provider.
//! `crate::voice` decides where to send the transcript.
mod capture;
mod input_state;
pub mod keys;
mod local;
#[cfg(not(test))]
mod microphone;
#[cfg(test)]
#[path = "synthetic_mic.rs"]
mod microphone;
mod ordered;
#[cfg(test)]
mod ordering_tests;
mod output;
mod protocol;
mod service;
mod socket;
mod sound;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod wire_test;

pub use crate::store::Provider;
use output::Output;
pub use service::Service;

type VoiceResult<T> = Result<T, &'static str>;

/// Checks the expected filename, size and supported x86 CPU features without loading the weights.
pub fn model() -> bool {
    local::detect().is_some()
}

// Keep the 20 ms frames inline. The real-time callback must not box each one.
#[allow(clippy::large_enum_variant)]
enum Packet {
    Audio(sound::Frame),
    Boundary(bool),
}
const MIN_FRAMES: u32 = 6;
fn audible(frame: &sound::Frame) -> bool {
    frame.iter().any(|v| v.unsigned_abs() > 96)
}
