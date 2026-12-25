//! Test capture replays a verified audio fixture at real-time speed through the normal bounded
//! queue. It never opens a microphone.
use super::{Packet, VoiceResult, tests};
use std::{
    sync::{
        Arc,
        atomic::{AtomicU32, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use tokio::sync::mpsc::Sender;
static FINISHED: AtomicU32 = AtomicU32::new(0);

pub(super) struct Input(Arc<AtomicU32>);
impl Input {
    pub fn start(tx: Sender<Packet>) -> VoiceResult<Self> {
        let clip = tests::fixture();
        let state = Arc::new(AtomicU32::new(0));
        let sent = state.clone();
        thread::spawn(move || {
            let start = Instant::now();
            for (i, samples) in clip.into_iter().enumerate() {
                let at = start + Duration::from_millis(20 * (i as u64 + 1));
                thread::sleep(at.saturating_duration_since(Instant::now()));
                if tx.try_send(Packet::Audio(samples)).is_err() {
                    sent.store(u32::MAX, Ordering::Release);
                    return;
                }
                sent.fetch_add(1, Ordering::Release);
            }
            FINISHED.fetch_add(1, Ordering::Release);
        });
        Ok(Self(state))
    }
    pub fn frames(&self) -> VoiceResult<u32> {
        match self.0.load(Ordering::Acquire) {
            u32::MAX => Err("capture"),
            n => Ok(n),
        }
    }
    pub fn silent(&self) -> bool {
        false
    }
    pub fn level(&self) -> f32 {
        0.0
    }
    pub fn gap(&self) -> bool {
        false
    }
}
