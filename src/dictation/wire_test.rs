//! An in-memory WebSocket returns later turns before the first one. No API or audio device is
//! involved.
use super::{Output, Packet, Provider, protocol, socket, sound::SAMPLES};
use base64::{Engine, engine::general_purpose::STANDARD};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::{
    sync::{mpsc, watch},
    time::{sleep, sleep_until, timeout},
};
use tokio_tungstenite::{
    WebSocketStream,
    tungstenite::{Message, protocol::Role},
};

const MS: u64 = 20;
const N: usize = 16;

async fn batch() {
    let (a, b) = tokio::io::duplex(16_384);
    let mut client = WebSocketStream::from_raw_socket(a, Role::Client, None).await;
    let mut server = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
    let (tx, mut rx) = mpsc::channel(180);
    let (_alive, control) = watch::channel(false);
    let first = Instant::now();
    let elapsed = move || first.elapsed().as_millis() as u64;
    let events = Arc::new(Mutex::new(Vec::new()));
    let logs = events.clone();
    let mut out = Output::new(
        1,
        Arc::new(move |v| logs.lock().unwrap().push((elapsed(), v))),
        control,
    );
    let feed = async {
        let mut presses = Vec::new();
        for i in 0..3 {
            for j in 0..N {
                sleep_until((first + Duration::from_millis(((i * N + j + 1) as u64) * MS)).into())
                    .await;
                tx.send(Packet::Audio([(i + 1) as i16; SAMPLES].map(|v| v * 1024)))
                    .await
                    .unwrap();
            }
            presses.push(elapsed());
            tx.send(Packet::Boundary(i < 2)).await.unwrap();
        }
        presses
    };
    let serve = async {
        let (send, mut recv) = mpsc::channel::<Value>(24);
        let mut starts = Vec::new();
        let mut commits = Vec::new();
        let mut replies = Vec::new();
        let mut frames = 0;
        loop {
            tokio::select! {
              frame=server.next()=>{
               let msg=frame.unwrap().unwrap();
               if msg.is_close(){break;}
               let v:Value=serde_json::from_str(msg.to_text().unwrap()).unwrap();
               match v["type"].as_str().unwrap(){
                "session.update"=>{
                  assert_eq!(v,protocol::configure());
                  send.try_send(json!({"type":"session.updated","session":v["session"]})).unwrap();
                },
                "input_audio_buffer.append"=>{
                  if frames==0{starts.push(elapsed());}
                  let data=STANDARD.decode(v["audio"].as_str().unwrap()).unwrap();
                  assert!(data.len().is_multiple_of(SAMPLES * 2));
                  assert!(data.chunks_exact(2).all(|p|i16::from_le_bytes([p[0],p[1]])==1024*(commits.len() as i16+1)));
                  frames+=data.len()/(SAMPLES*2);
                },
                "input_audio_buffer.commit"=>{
                  assert_eq!(frames,N);frames=0;
                  let turn=commits.len();commits.push(elapsed());
                  let tx=send.clone();
                  tokio::spawn(async move {
                    let id=format!("item-{turn}");
                    sleep(Duration::from_millis(32)).await;
                    tx.send(json!({"type":"input_audio_buffer.committed","item_id":id})).await.unwrap();
                    tx.send(json!({"type":"conversation.item.input_audio_transcription.delta","item_id":id,"delta":"Draft"})).await.unwrap();
                    sleep(Duration::from_millis([760,100,60][turn])).await;
                    tx.send(json!({"type":"conversation.item.input_audio_transcription.completed","item_id":id,"transcript":format!("Words {turn}")})).await.unwrap();
                  });
                },
                _=>panic!("Unexpected client event")
               }
              },
              row=recv.recv()=>{
                let v=row.unwrap();
                if v.get("transcript").is_some(){replies.push((elapsed(),v["item_id"].clone()));}
                server.send(Message::text(v.to_string())).await.unwrap();
              }
            }
        }
        (starts, commits, replies)
    };
    let run = async {
        socket::initialize(&mut client).await.unwrap();
        assert!(
            !socket::turns(&mut client, Provider::OpenAi, &mut rx, &mut out)
                .await
                .unwrap()
        );
    };
    let (keys, (starts, commits, replies), ()) = tokio::join!(feed, serve, run);
    let events = events.lock().unwrap();
    let finals: Vec<_> = events
        .iter()
        .filter(|(_, v)| v["event"] == "final")
        .collect();
    let shown: Vec<_> = finals.iter().map(|(at, _)| *at).collect();
    let waits: Vec<_> = shown.iter().zip(&keys).map(|(a, b)| a - b).collect();
    eprintln!(
        "TRACE {}",
        json!({"delay":protocol::configure()["session"]["audio"]["input"]["transcription"]["delay"],"boundaries":keys,"firstAudio":starts,"commits":commits,"serverFinals":replies,"delivered":shown,"boundaryToText":waits})
    );
    assert_eq!(finals.len(), 3);
    let first_final = replies.iter().find(|(_, id)| id == "item-0").unwrap().0;
    assert!(
        commits[1] < first_final,
        "the second commit waited for recognition"
    );
    assert!(
        replies
            .iter()
            .any(|(at, id)| id == "item-1" && *at < first_final)
    );
    for (i, (_, v)) in finals.into_iter().enumerate() {
        assert_eq!(v["seq"], i);
        assert_eq!(v["more"], i < 2);
        assert_eq!(v["text"], format!("Words {i}"));
    }
}

#[test]
fn rapid_paragraphs() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            timeout(Duration::from_secs(5), batch()).await.unwrap();
        });
}

pub(super) const SYNTHETIC: &str = "sk-synthetic-only-loopback";

#[test]
fn silence_and_too_short_do_not_send_or_commit_audio() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    runtime.block_on(async {
        let (a, b) = tokio::io::duplex(16_384);
        let mut client = WebSocketStream::from_raw_socket(a, Role::Client, None).await;
        let mut server = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
        let (tx, mut rx) = mpsc::channel(40);
        let (_keep, control) = watch::channel(false);
        let saved = Arc::new(Mutex::new(Vec::new()));
        let sink = saved.clone();
        let mut out = Output::new(1, Arc::new(move |v| sink.lock().unwrap().push(v)), control);
        for _ in 0..24 {
            tx.send(Packet::Audio([0; SAMPLES])).await.unwrap();
        }
        tx.send(Packet::Boundary(true)).await.unwrap();
        for _ in 1..super::MIN_FRAMES {
            tx.send(Packet::Audio([1024; SAMPLES])).await.unwrap();
        }
        tx.send(Packet::Boundary(false)).await.unwrap();
        assert!(
            !timeout(
                Duration::from_secs(2),
                socket::turns(&mut client, Provider::OpenAi, &mut rx, &mut out)
            )
            .await
            .unwrap()
            .unwrap()
        );
        assert!(server.next().await.unwrap().unwrap().is_close());
        let replies = saved.lock().unwrap();
        assert_eq!(replies.len(), 2);
        assert!(
            replies
                .iter()
                .all(|v| v["event"] == "final" && v["text"] == "")
        );
    });
}

#[test]
fn a_broken_deepgram_connection_gives_back_what_it_heard() {
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    runtime.block_on(async {
        let (a, b) = tokio::io::duplex(16_384);
        let mut client = WebSocketStream::from_raw_socket(a, Role::Client, None).await;
        let mut server = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
        let (_tx, mut rx) = mpsc::channel(20);
        let (_keep, control) = watch::channel(false);
        let saved = Arc::new(Mutex::new(Vec::new()));
        let sink = saved.clone();
        let mut out = Output::new(1, Arc::new(move |v| sink.lock().unwrap().push(v)), control);
        for (word, done) in [("Half a", true), ("sentence", false)] {
            let row = json!({"type":"Results","is_final":done,"channel":{"alternatives":[{"transcript":word}]}});
            server.send(Message::text(row.to_string())).await.unwrap();
        }
        drop(server);
        let result = timeout(Duration::from_secs(2), socket::turns(&mut client, Provider::Deepgram, &mut rx, &mut out)).await.unwrap();
        assert_eq!(result, Err("network"));
        let last = saved.lock().unwrap().last().cloned().unwrap();
        assert_eq!((last["event"].as_str(), last["phrases"][0].as_str()), (Some("recovery"), Some("Half a sentence")));
    });
}
#[test]
fn deepgram_closes_only_on_a_boundary_and_drains_until_metadata() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    runtime.block_on(async {
        let (a,b) = tokio::io::duplex(16_384);
        let mut client = WebSocketStream::from_raw_socket(a,Role::Client,None).await;
        let mut server = WebSocketStream::from_raw_socket(b,Role::Server,None).await;
        let (tx, mut rx) = mpsc::channel(20);
        let (_keep, control) = watch::channel(false);
        let saved = Arc::new(Mutex::new(Vec::new()));
        let sink = saved.clone();
        let mut out = Output::new(1,Arc::new(move |v| sink.lock().unwrap().push(v)),control);
        for _ in 0..N {tx.send(Packet::Audio([1024; SAMPLES])).await.unwrap();}
        tx.send(Packet::Boundary(true)).await.unwrap();
        tx.send(Packet::Audio([3072; SAMPLES])).await.unwrap();
        let serve = async {
            let mut size = 0;
            while let Some(Ok(frame)) = server.next().await {
                if frame.is_binary() {
                    size += frame.len();
                    continue;
                }
                assert_eq!(serde_json::from_str::<Value>(frame.to_text().unwrap()).unwrap(),json!({"type":"CloseStream"}));
                assert_eq!(size, N*SAMPLES*2);
                for (word, final_word) in [("First", true), ("draft", false), ("sentence.", true)] {
                    let row = json!({"type":"Results","is_final":final_word,"channel":{"alternatives":[{"transcript":word}]}});
                    server.send(Message::text(row.to_string())).await.unwrap();
                }
                server.send(Message::text(json!({"type":"Metadata"}).to_string())).await.unwrap();
                return;
            }
            panic!("No end-of-stream request");
        };
        let run = async {
            assert!(socket::turns(&mut client,Provider::Deepgram,&mut rx,&mut out).await.unwrap());
            assert!(matches!(rx.try_recv(),Ok(Packet::Audio(frame)) if frame[0] == 3072));
        };
        timeout(Duration::from_secs(2),async {tokio::join!(serve, run);}).await.unwrap();
        let replies = saved.lock().unwrap();
        let last = replies.last().unwrap();
        assert_eq!(last["text"], "First sentence.");
        assert_eq!(last["event"], "final");
        assert_eq!(last["more"], true);
    });
}

/// The desktop smoke test uses the capture queue, wire protocol and delivery path with an
/// in-memory transport.
pub(super) async fn replay(
    provider: Provider,
    key: &[u8],
    rx: &mut mpsc::Receiver<Packet>,
    out: &mut Output,
) -> super::VoiceResult<()> {
    if provider != Provider::OpenAi || key != SYNTHETIC.as_bytes() {
        return Err("key");
    }
    let (a, b) = tokio::io::duplex(16_384);
    let mut client = WebSocketStream::from_raw_socket(a, Role::Client, None).await;
    let mut server = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
    let run = async {
        socket::initialize(&mut client).await?;
        socket::turns(&mut client, provider, rx, out).await?;
        Ok::<(), &'static str>(())
    };
    let respond = async {
        let mut bytes = Vec::new();
        let mut start = None;
        while let Some(Ok(msg)) = server.next().await {
            if msg.is_close() {
                break;
            }
            let v: Value = serde_json::from_str(msg.to_text().unwrap()).unwrap();
            let reply = match v["type"].as_str() {
                Some("session.update") => {
                    assert_eq!(v, protocol::configure());
                    // Complete the handshake while the generated clip is playing.
                    sleep(Duration::from_millis(450)).await;
                    json!({"type":"session.updated","session":v["session"]})
                }
                Some("input_audio_buffer.append") => {
                    bytes.extend(STANDARD.decode(v["audio"].as_str().unwrap()).unwrap());
                    if start.is_some() || bytes.len() < SAMPLES * 2 * 28 {
                        continue;
                    }
                    start = Some(Instant::now());
                    json!({"type":"conversation.item.input_audio_transcription.delta","item_id":"a","delta":"The green"})
                }
                Some("input_audio_buffer.commit") => {
                    let expected = super::tests::frames()
                        .into_iter()
                        .flatten()
                        .flat_map(i16::to_le_bytes);
                    assert!(bytes.iter().copied().eq(expected));
                    server
                        .send(Message::text(
                            json!({"type":"input_audio_buffer.committed","item_id":"a"})
                                .to_string(),
                        ))
                        .await
                        .unwrap();
                    let at = Instant::now();
                    sleep(Duration::from_millis(200)).await;
                    eprintln!("Synthetic commit to response {:?}", at.elapsed());
                    json!({"type":"conversation.item.input_audio_transcription.completed","item_id":"a","transcript":"The green notebook has seven pages."})
                }
                _ => return Err("protocol"),
            };
            server
                .send(Message::text(reply.to_string()))
                .await
                .map_err(|_| "network")?;
        }
        Ok::<(), &'static str>(())
    };
    tokio::try_join!(run, respond)?;
    Ok(())
}
