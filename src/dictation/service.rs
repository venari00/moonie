//! Start the recorder thread on first use. Unload the local model after 90 idle seconds.
use super::{
    Provider, VoiceResult,
    capture::{Capture, Warm},
    output::Sink,
};
use serde_json::json;
use std::{
    sync::{
        OnceLock,
        mpsc::{Receiver, RecvTimeoutError, SyncSender, sync_channel},
    },
    thread,
    time::Duration,
};
use zeroize::Zeroizing;

enum Message {
    Start(u64, Provider, Zeroizing<Vec<u8>>),
    Stop(u64),
    Cancel(u64),
    Exit,
}
pub struct Service {
    sink: Sink,
    worker: OnceLock<SyncSender<Message>>,
}
impl Service {
    /// Events share the ID passed to `start`. An `end` event carries the error code on failure.
    pub fn new(sink: Sink) -> Self {
        Self { sink, worker: OnceLock::new() }
    }
    pub fn start(&self, id: u64, provider: Provider, key: Zeroizing<Vec<u8>>) {
        self.worker.get_or_init(|| {
            let (tx, rx) = sync_channel(16);
            let sink = self.sink.clone();
            let _ = thread::Builder::new().name("dictation".into()).spawn(move || serve(sink, rx));
            tx
        });
        if !self.send(Message::Start(id, provider, key)) {
            (self.sink)(json!({"event":"end","id":id,"code":"busy"}));
        }
    }
    pub fn stop(&self, id: u64) {
        self.send(Message::Stop(id));
    }
    pub fn cancel(&self, id: u64) {
        self.send(Message::Cancel(id));
    }
    fn send(&self, message: Message) -> bool {
        self.worker.get().is_some_and(|tx| tx.try_send(message).is_ok())
    }
}
impl Drop for Service {
    fn drop(&mut self) {
        self.send(Message::Exit);
    }
}
fn serve(sink: Sink, rx: Receiver<Message>) {
    let mut warm: Warm = None;
    let mut active: Option<Capture> = None;
    loop {
        if let Some(current) = &mut active
            && current.finished()
        {
            warm = active.take().unwrap().join(&sink);
        }
        let wait = if active.is_some() {
            Duration::from_millis(25)
        } else if let Some((_, time)) = &warm {
            let left = Duration::from_secs(90).saturating_sub(time.elapsed());
            if left.is_zero() {
                warm = None;
                continue;
            }
            left
        } else {
            Duration::from_secs(86400)
        };
        match rx.recv_timeout(wait) {
            Err(RecvTimeoutError::Timeout) => {}
            Ok(Message::Exit) | Err(RecvTimeoutError::Disconnected) => {
                if let Some(current) = &mut active {
                    current.cancel("cancel");
                }
                return;
            }
            Ok(Message::Start(id, provider, key)) => {
                let begun: VoiceResult<Capture> = if active.is_some() {
                    Err("busy")
                } else {
                    Capture::start(key, id, provider, sink.clone(), &mut warm)
                };
                match begun {
                    Ok(capture) => active = Some(capture),
                    Err(code) => sink(json!({"event":"end","id":id,"code":code})),
                }
            }
            Ok(Message::Stop(id)) => {
                if let Some(current) = active.as_mut().filter(|c| c.id == id) {
                    current.boundary(false);
                }
            }
            Ok(Message::Cancel(id)) => {
                if let Some(current) = active.as_mut().filter(|c| c.id == id) {
                    current.cancel("cancel");
                }
            }
        }
    }
}
