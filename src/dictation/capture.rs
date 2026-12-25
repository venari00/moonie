//! Stopping capture does not wait for connection setup or recognition. The next session waits for
//! the previous result.
#[cfg(not(test))]
use super::socket::recognize as stream;
#[cfg(test)]
use super::wire_test::replay as stream;
use super::{Output, Packet, Provider, VoiceResult, local, microphone, output::Sink};
use serde_json::json;
use std::{
    thread,
    time::{Duration, Instant},
};
use tokio::sync::{mpsc, watch};
use transcribe_cpp::Model;
use zeroize::Zeroizing;

pub(super) type Warm = Option<(Model, Instant)>;
pub(super) struct Capture {
    pub id: u64,
    input: Option<microphone::Input>,
    tx: Option<mpsc::Sender<Packet>>,
    stop: watch::Sender<bool>,
    clock: Instant,
    last_change: Instant,
    last_frame: u32,
    stopped: Option<Instant>,
    failure: Option<&'static str>,
    gap: bool,
    sink: Option<Sink>,
    level: Instant,
    worker: thread::JoinHandle<(VoiceResult<()>, Warm)>,
}
impl Capture {
    pub fn start(
        key: Zeroizing<Vec<u8>>,
        id: u64,
        provider: Provider,
        sink: Sink,
        cache: &mut Warm,
    ) -> VoiceResult<Self> {
        // Buffer up to eight seconds of audio while the model or connection starts. Overflow ends
        // the session rather than dropping words.
        let (tx, mut rx) = mpsc::channel(400);
        let (stop, cancel) = watch::channel(false);
        let input = microphone::Input::start(tx.clone())?;
        let clock = Instant::now();
        (sink)(json!({"event":"listening","id":id,"provider":provider}));
        let meter = sink.clone();
        let mut out = Output::new(id, sink, cancel);
        let warm = cache.take();
        let worker = thread::Builder::new()
            .name("recognition".into())
            .spawn(move || {
                if provider == Provider::Local {
                    let model = match warm {
                        Some((model, _)) => Ok(model),
                        None => local::load(),
                    };
                    let model = match model {
                        Ok(m) => m,
                        Err(e) => return (Err(e), None),
                    };
                    let cores = thread::available_parallelism().map_or(2, |n| n.get());
                    let result = out.check().and_then(|_| {
                        let mut session = local::session(&model, (cores / 2).clamp(1, 6) as i32)?;
                        local::recognize(
                            &mut session,
                            &local::window(2080, 560, 240),
                            &mut rx,
                            &mut out,
                        )
                    });
                    (result, Some((model, Instant::now())))
                } else {
                    drop(warm);
                    let result = tokio::runtime::Builder::new_current_thread()
                        .enable_all()
                        .build()
                        .map_err(|_| "network")
                        .and_then(|runtime| {
                            runtime.block_on(stream(provider, &key, &mut rx, &mut out))
                        });
                    (result, None)
                }
            })
            .map_err(|_| "busy")?;
        Ok(Self {
            id,
            input: Some(input),
            tx: Some(tx),
            stop,
            clock,
            last_change: clock,
            last_frame: 0,
            stopped: None,
            failure: None,
            gap: false,
            sink: Some(meter),
            level: clock,
            worker,
        })
    }
    pub fn boundary(&mut self, more: bool) {
        let Some(tx) = &self.tx else { return };
        // Queue the final boundary before stopping the device: the driver can wait for a
        // callback, and its late frames must not reach recognition.
        if let Some(input) = &self.input {
            if let Err(code) = input.frames() {
                self.cancel(code);
                return;
            }
            self.gap |= input.gap();
        }
        match tx.try_send(Packet::Boundary(more)) {
            Err(mpsc::error::TrySendError::Full(_)) => return self.cancel("backlog"),
            Err(mpsc::error::TrySendError::Closed(_)) => return,
            Ok(()) => {}
        }
        if !more {
            self.stopped = Some(Instant::now());
            self.tx.take();
            self.input.take();
        }
    }
    pub fn cancel(&mut self, why: &'static str) {
        self.failure.get_or_insert(why);
        let _ = self.stop.send(true);
        // Drop both senders so `blocking_recv` wakes even when the device stops producing frames.
        self.tx.take();
        self.input.take();
    }
    pub fn finished(&mut self) -> bool {
        if self.worker.is_finished() {
            return true;
        }
        if let Some(input) = &self.input {
            // Update the level meter about ten times per second.
            if self.level.elapsed() >= Duration::from_millis(95) {
                if let Some(sink) = &self.sink {
                    (sink)(json!({"event":"level","id":self.id,"value":input.level()}));
                }
                self.level = Instant::now();
            }
            let silent = input.silent();
            match input.frames() {
                Ok(n) if n != self.last_frame => {
                    self.last_frame = n;
                    self.last_change = Instant::now()
                }
                Ok(_) if self.last_change.elapsed() < Duration::from_secs(3) => {}
                Ok(_) => self.cancel(if self.last_frame == 0 {
                    "no-input"
                } else {
                    "stalled"
                }),
                Err(code) => self.cancel(code),
            }
            if silent || self.clock.elapsed() >= Duration::from_secs(90) {
                self.boundary(false)
            }
        } else if self
            .stopped
            .is_some_and(|t| t.elapsed() > Duration::from_secs(12))
        {
            self.cancel("timeout")
        }
        false
    }
    pub fn join(self, sink: &Sink) -> Warm {
        let (answer, cache) = self.worker.join().unwrap_or((Err("recognition"), None));
        let code = self.failure.or(answer.err());
        (sink)(json!({"event":"end","id":self.id,"code":code,"gap":self.gap}));
        cache
    }
}

#[test]
fn cancel_wakes_idle_receiver_without_another_microphone_callback() {
    let (tx, mut rx) = mpsc::channel(1);
    let (stop, cancelled) = watch::channel(false);
    let (done, observe) = std::sync::mpsc::channel();
    let clock = Instant::now();
    let mut capture = Capture {
        id: 8,
        input: None,
        tx: Some(tx),
        stop,
        clock,
        last_change: clock,
        last_frame: 0,
        stopped: None,
        failure: None,
        gap: false,
        sink: None,
        level: clock,
        worker: thread::spawn(move || {
            assert!(rx.blocking_recv().is_none());
            assert!(*cancelled.borrow());
            done.send(()).unwrap();
            (Err("cancel"), None)
        }),
    };
    capture.cancel("cancel");
    observe.recv_timeout(Duration::from_secs(2)).unwrap();
    let sink: Sink = std::sync::Arc::new(|v| assert_eq!(v["code"], "cancel"));
    assert!(capture.join(&sink).is_none());
}
