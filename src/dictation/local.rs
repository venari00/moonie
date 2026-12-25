//! Detection reads file metadata only. The recognition worker verifies the weights before loading
//! the model.
use super::{
    Output, Packet, VoiceResult,
    sound::{Converter, RATE},
};
use sha2::{Digest, Sha256};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::Read,
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
};
use transcribe_cpp::{Backend, Model, ModelOptions, Session, SessionOptions};

const NAME: &str = "parakeet-unified-en-0.6b-Q8_0.gguf";
const SIZE: u64 = 731_357_568;
const DIGEST: &str = "4b50b6dd862bf6e346929aaf4f5eaacec003bfa3f56462d6c874b41ef2f38795";

pub(super) fn detect() -> Option<PathBuf> {
    #[cfg(target_arch = "x86_64")]
    if !std::is_x86_feature_detected!("avx2")
        || !std::is_x86_feature_detected!("fma")
        || !std::is_x86_feature_detected!("f16c")
        || !std::is_x86_feature_detected!("sse4.2")
    {
        return None;
    }
    [
        env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("models"))),
        Some(crate::store::folder().join("models")),
        env::var_os("MOONIE_MODEL_DIR").map(PathBuf::from),
    ]
    .into_iter()
    .flatten()
    .map(|folder| folder.join(NAME))
    .find(|file| fs::symlink_metadata(file).is_ok_and(|m| m.is_file() && m.len() == SIZE))
}
/// Deny writes and replacement while the weights are being verified and loaded.
fn open(path: &Path) -> std::io::Result<File> {
    const SHARE_READ: u32 = 1;
    OpenOptions::new().read(true).share_mode(SHARE_READ).open(path)
}

pub(super) fn load() -> VoiceResult<Model> {
    transcribe_cpp::disable_logging();
    let path = detect().ok_or("missing")?;
    let mut file = open(&path).map_err(|_| "model")?;
    let mut digest = Sha256::new();
    let mut buffer = vec![0; 1024 * 1024];
    loop {
        let n = file.read(&mut buffer).map_err(|_| "model")?;
        if n == 0 {
            break;
        }
        digest.update(&buffer[..n]);
    }
    if format!("{:x}", digest.finalize()) != DIGEST {
        return Err("model");
    }
    let model = Model::load_with(
        &path,
        &ModelOptions {
            backend: Backend::Cpu,
            no_mmap: true,
            ..Default::default()
        },
    )
    .map_err(|_| "model")?;
    drop(file);
    Ok(model)
}

pub(super) fn session(model: &Model, threads: i32) -> VoiceResult<Session> {
    model
        .session_with(&SessionOptions {
            n_threads: threads,
            ..Default::default()
        })
        .map_err(|_| "model")
}

pub(super) fn window(left: i32, chunk: i32, right: i32) -> transcribe_cpp::StreamOptions {
    use transcribe_cpp::{ParakeetBufferedStreamOptions, StreamExtension};
    transcribe_cpp::StreamOptions {
        family: Some(StreamExtension::ParakeetBuffered(
            ParakeetBufferedStreamOptions {
                left_ms: Some(left),
                chunk_ms: Some(chunk),
                right_ms: Some(right),
            },
        )),
        ..Default::default()
    }
}

pub(super) fn recognize(
    session: &mut Session,
    options: &transcribe_cpp::StreamOptions,
    rx: &mut tokio::sync::mpsc::Receiver<Packet>,
    out: &mut Output,
) -> VoiceResult<()> {
    let mut stream = session
        .stream(&Default::default(), options)
        .map_err(|_| "model")?;
    let mut converter = Converter::new(RATE, 16_000);
    let mut audio = Vec::with_capacity(320);
    let mut frames = 0;
    let mut voiced = false;
    while let Some(packet) = rx.blocking_recv() {
        out.check()?;
        match packet {
            Packet::Audio(frame) => {
                frames += 1;
                voiced |= super::audible(&frame);
                audio.clear();
                for sample in frame {
                    converter.push(sample as f32 / 32768., |v| audio.push(v));
                }
                let update = stream.feed(&audio).map_err(|_| "model")?;
                if voiced && update.result_changed {
                    out.preview(stream.text().display())?;
                }
            }
            Packet::Boundary(more) => {
                if frames >= super::MIN_FRAMES && voiced {
                    stream.finalize().map_err(|_| "model")?;
                    out.complete(stream.text().full, more)?;
                } else {
                    out.complete(String::new(), more)?;
                }
                if !more {
                    return Ok(());
                }
                frames = 0;
                voiced = false;
                drop(stream);
                stream = session
                    .stream(&Default::default(), options)
                    .map_err(|_| "model")?;
            }
        }
    }
    Err("cancel")
}
