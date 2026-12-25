//! Capture stays in the native host. The page receives neither audio nor device IDs.
use super::{
    Packet, VoiceResult,
    input_state::InputState,
    sound::{Converter, RATE, SAMPLES},
};
use cpal::{
    FromSample, Sample, SampleFormat, SizedSample, Stream, StreamConfig,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use std::sync::Arc;
use tokio::sync::mpsc::Sender;

pub(super) struct Input {
    _stream: Stream,
    state: Arc<InputState>,
}
impl Input {
    pub fn start(tx: Sender<Packet>) -> VoiceResult<Self> {
        let device = cpal::default_host()
            .default_input_device()
            .ok_or("microphone")?;
        let cfg = device.default_input_config().map_err(|_| "microphone")?;
        if !(8_000..=384_000).contains(&cfg.sample_rate()) || !(1..=32).contains(&cfg.channels()) {
            return Err("microphone");
        }
        let format = cfg.sample_format();
        let config = cfg.into();
        let state = Arc::new(InputState::default());
        let init = (&device, config, tx, state.clone());
        let stream = match format {
            SampleFormat::F32 => build::<f32>(init),
            SampleFormat::I16 => build::<i16>(init),
            SampleFormat::I24 => build::<cpal::I24>(init),
            SampleFormat::U16 => build::<u16>(init),
            SampleFormat::I32 => build::<i32>(init),
            _ => return Err("microphone"),
        }?;
        stream.play().map_err(|_| "microphone")?;
        Ok(Self {
            _stream: stream,
            state,
        })
    }
    pub fn frames(&self) -> VoiceResult<u32> {
        self.state.frames()
    }
    pub fn silent(&self) -> bool {
        self.state.silent()
    }
    pub fn level(&self) -> f32 {
        self.state.level()
    }
    pub fn gap(&self) -> bool {
        self.state.gap()
    }
}
type Init<'a> = (
    &'a cpal::Device,
    StreamConfig,
    Sender<Packet>,
    Arc<InputState>,
);

fn build<T: Sample + SizedSample>(init: Init<'_>) -> VoiceResult<Stream>
where
    f32: FromSample<T>,
{
    let (device, config, tx, state) = init;
    let failure = state.clone();
    let mut resample = Converter::new(config.sample_rate, RATE);
    let channels = config.channels as usize;
    let mut frame = [0; SAMPLES];
    let mut i = 0;
    device
        .build_input_stream(
            config,
            move |data: &[T], _| {
                if state.frames().is_err() {
                    return;
                }
                for group in data.chunks_exact(channels) {
                    let mono: f32 =
                        group.iter().map(|v| v.to_sample::<f32>()).sum::<f32>() / channels as f32;
                    resample.push(mono, |v| {
                        frame[i] = (v.clamp(-1., 1.) * 32767.).round() as i16;
                        i += 1;
                        if i == SAMPLES {
                            i = 0;
                            state.record(&tx, frame);
                        }
                    });
                }
            },
            move |error| failure.report(error.kind()),
            None,
        )
        .map_err(|_| "microphone")
}
