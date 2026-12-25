//! Tracks audio frames, gaps and device errors across the driver callback and capture worker.
use super::{Packet, VoiceResult, sound::Frame};
use cpal::ErrorKind;
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, Ordering};
use tokio::sync::mpsc::{Sender, error::TrySendError};

const DEVICE: u8 = 1;
const BACKLOG: u8 = 2;

#[derive(Default)]
pub(super) struct InputState {
    failure: AtomicU8,
    gap: AtomicBool,
    frames: AtomicU32,
    quiet: AtomicU32,
    loudness: AtomicU32,
}

impl InputState {
    pub fn report(&self, kind: ErrorKind) {
        match kind {
            ErrorKind::RealtimeDenied => {}
            // WASAPI still delivers this packet. Only flag a gap if an earlier packet existed.
            ErrorKind::Xrun => {
                if self.frames.load(Ordering::Relaxed) != 0 {
                    self.gap.store(true, Ordering::Relaxed);
                }
            }
            _ => self.fail(DEVICE),
        }
    }
    fn fail(&self, cause: u8) {
        let _ = self
            .failure
            .compare_exchange(0, cause, Ordering::Relaxed, Ordering::Relaxed);
    }

    pub fn gap(&self) -> bool {
        self.gap.load(Ordering::Relaxed)
    }

    pub fn record(&self, tx: &Sender<Packet>, frame: Frame) {
        if self.frames().is_err() {
            return;
        }
        match tx.try_send(Packet::Audio(frame)) {
            Ok(()) => {}
            Err(TrySendError::Full(_)) => return self.fail(BACKLOG),
            // The recognition worker has the actual provider error. Never
            // replace it with a spurious microphone error during teardown.
            Err(TrySendError::Closed(_)) => return,
        }
        // Keep the highest frame RMS until the meter reads it.
        let sum: f64 = frame.iter().map(|v| f64::from(*v).powi(2)).sum();
        self.loudness.fetch_max((sum / frame.len() as f64).sqrt() as u32, Ordering::Relaxed);
        if super::audible(&frame) {
            self.quiet.store(0, Ordering::Relaxed);
        } else {
            self.quiet.fetch_add(1, Ordering::Relaxed);
        }
        self.frames.fetch_add(1, Ordering::Relaxed);
    }

    pub fn frames(&self) -> VoiceResult<u32> {
        match self.failure.load(Ordering::Relaxed) {
            DEVICE => Err("device"),
            BACKLOG => Err("backlog"),
            _ => Ok(self.frames.load(Ordering::Relaxed)),
        }
    }

    /// Peak frame RMS since the last read, normalized to [0, 1].
    #[cfg_attr(test, allow(dead_code))]
    pub fn level(&self) -> f32 {
        self.loudness.swap(0, Ordering::Relaxed) as f32 / 32768.0
    }

    pub fn silent(&self) -> bool {
        self.quiet.load(Ordering::Relaxed) >= 400
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dictation::sound::SAMPLES;
    #[test]
    fn wasapi_discontinuity_still_delivers_the_following_packet() {
        let state = InputState::default();
        let (tx, mut rx) = tokio::sync::mpsc::channel(2);
        state.report(ErrorKind::RealtimeDenied);
        state.report(ErrorKind::Xrun);
        assert!(!state.gap());
        state.record(&tx, [1000; SAMPLES]);
        // CPAL reports DATA_DISCONTINUITY, then invokes the data callback
        // for the same packet. The stream remains usable.
        state.report(ErrorKind::Xrun);
        state.record(&tx, [2000; SAMPLES]);
        assert_eq!(state.frames(), Ok(2));
        assert!(state.gap());
        for value in [1000, 2000] {
            assert!(matches!(rx.try_recv(), Ok(Packet::Audio(f)) if f == [value; SAMPLES]));
        }
        assert!(!state.silent());
        state.report(ErrorKind::DeviceNotAvailable);
        assert_eq!(state.frames(), Err("device"));
    }
    #[test]
    fn queue_overflow_is_distinct_from_a_completed_consumer() {
        let (tx, rx) = tokio::sync::mpsc::channel(1);
        let full = InputState::default();
        full.record(&tx, [1; SAMPLES]);
        full.record(&tx, [2; SAMPLES]);
        assert_eq!(full.frames(), Err("backlog"));
        drop(rx);
        let closed = InputState::default();
        closed.record(&tx, [3; SAMPLES]);
        assert_eq!(closed.frames(), Ok(0));
    }
}
