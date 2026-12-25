//! Ignored tests use one verified synthetic English utterance. They do not read notes or open the
//! microphone.
use super::{
    Output, Packet, local,
    sound::{Frame, RATE, SAMPLES},
};
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::{mpsc, watch};

const EXPECTED: &str = "150fdf7ecf83cc56b49cc643b21b9f553c3ec7da0df8a5472613c0d2cb29013a";
pub(super) fn check_clip(bytes: &[u8]) -> bool {
    !bytes.is_empty()
        && bytes.len().is_multiple_of(2)
        && bytes.len() <= RATE as usize * 2 * 5
        && format!("{:x}", Sha256::digest(bytes)) == EXPECTED
}
pub(super) fn frames() -> Vec<Frame> {
    let path = env::var_os("NOTES_SYNTHETIC_CLIP").expect("supply the generated test clip");
    assert_eq!(fs::metadata(&path).unwrap().len(), 137_976);
    let bytes = fs::read(path).unwrap();
    assert!(check_clip(&bytes));
    packets(&bytes)
}
fn packets(bytes: &[u8]) -> Vec<Frame> {
    bytes
        .chunks(SAMPLES * 2)
        .map(|part| {
            let mut frame = [0; SAMPLES];
            for (sample, bytes) in frame.iter_mut().zip(part.chunks_exact(2)) {
                *sample = i16::from_le_bytes([bytes[0], bytes[1]]);
            }
            frame
        })
        .collect()
}
#[test]
fn rejects_other_audio_and_too_many_samples() {
    for clip in [vec![], vec![0; 137_976], vec![0; 240_002]] {
        assert!(!check_clip(&clip));
    }
}
#[test]
#[ignore = "reads the pinned local Parakeet model and a fixed synthetic phrase, no network"]
fn local_clip() {
    let audio = fixture();
    let repetitions = if env::var_os("NOTES_LOCAL_LONG_CLIP").is_some() {
        1
    } else {
        2
    };
    trials(audio, repetitions);
}
pub(super) fn fixture() -> Vec<Frame> {
    if let Some(path) = env::var_os("NOTES_LOCAL_LONG_CLIP") {
        assert_eq!(fs::metadata(&path).unwrap().len(), 571416);
        let bytes = fs::read(path).unwrap();
        assert_eq!(
            format!("{:x}", Sha256::digest(&bytes)),
            "59efb07f75ba2af6de89e2ab54a44b5578e85cdcfea951b6b4acdd476964d48f"
        );
        packets(&bytes)
    } else {
        frames()
    }
}
fn trials(audio: Vec<Frame>, repetitions: usize) {
    let start = Instant::now();
    for _ in 0..10 {
        assert!(local::detect().is_some());
    }
    eprintln!("Ten probes {:?}", start.elapsed());
    let load = Instant::now();
    let model = local::load().expect("verified local model");
    eprintln!("First verification and load {:?}", load.elapsed());
    for (threads, left, chunk, right) in [
        (6, 5600, 1040, 1040),
        (6, 3200, 480, 160),
        (6, 2080, 560, 240),
        (8, 2080, 480, 160),
    ] {
        let mut session = local::session(&model, threads).unwrap();
        let options = local::window(left, chunk, right);
        eprintln!("threads {threads}, window {left}/{chunk}/{right}");
        let audio = audio.clone();
        let (_cancel, rx) = watch::channel(false);
        let (tx, mut input) = mpsc::channel(350);
        let time = Instant::now();
        let observations = Arc::new(Mutex::new(Vec::new()));
        let results = observations.clone();
        let mut out = Output::new(
            1,
            Arc::new(move |v| results.lock().unwrap().push((time.elapsed(), v))),
            rx,
        );
        let feeder = std::thread::spawn(move || {
            let mut boundaries = Vec::new();
            for n in 0..repetitions {
                for (i, frame) in audio.iter().enumerate() {
                    tx.blocking_send(Packet::Audio(*frame)).ok()?;
                    let at = time + Duration::from_millis(((n * audio.len() + i + 1) * 20) as u64);
                    std::thread::sleep(at.saturating_duration_since(Instant::now()));
                }
                boundaries.push(time.elapsed());
                tx.blocking_send(Packet::Boundary(n + 1 < repetitions))
                    .ok()?;
            }
            Some(boundaries)
        });
        local::recognize(&mut session, &options, &mut input, &mut out).expect("streaming");
        let boundaries = feeder.join().unwrap().unwrap();
        let events = observations.lock().unwrap();
        let finals: Vec<_> = events
            .iter()
            .filter(|(_, v)| v["event"] == "final")
            .collect();
        eprintln!(
            "First preview {:?}, {} events",
            events.first().map(|(d, _)| d),
            events.len()
        );
        assert_eq!(finals.len(), repetitions);
        for ((at, answer), boundary) in finals.into_iter().zip(boundaries) {
            eprintln!("Local end to text {:?} {}", *at - boundary, answer["text"]);
            assert!(!answer["text"].as_str().unwrap().is_empty());
        }
    }
}
