//! Use fixed endpoints and Windows TLS validation, with one handshake per connection. No
//! redirects, automatic retries, model fallback, surrounding text or note contents.
use super::{
    Output, Packet, Provider, VoiceResult,
    ordered::Ordered,
    protocol::{self, DeepgramTurn, Response},
    sound,
};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use std::time::Duration;
use tokio::{
    io::{AsyncRead, AsyncWrite},
    net::TcpStream,
    sync::mpsc::Receiver,
    time::timeout,
};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async_with_config,
    tungstenite::{
        self, Message, client::IntoClientRequest, http::HeaderValue, protocol::WebSocketConfig,
    },
};
use zeroize::Zeroizing;
type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;
const OPENAI: &str = "wss://api.openai.com/v1/realtime?intent=transcription";
const DEEPGRAM: &str = "wss://api.deepgram.com/v1/listen?model=nova-3&language=multi&encoding=linear16&sample_rate=24000&channels=1&interim_results=true&smart_format=true";

fn handshake(
    provider: Provider,
    key: &[u8],
) -> VoiceResult<tungstenite::handshake::client::Request> {
    let (url, scheme) = match provider {
        Provider::OpenAi => (OPENAI, "Bearer "),
        Provider::Deepgram => (DEEPGRAM, "Token "),
        Provider::Local => return Err("select"),
    };
    if !super::keys::valid(key) {
        return Err("key");
    }
    let mut request = url.into_client_request().map_err(|_| "network")?;
    let mut bytes = Zeroizing::new(scheme.as_bytes().to_vec());
    bytes.extend_from_slice(key);
    let mut auth = HeaderValue::from_bytes(&bytes).map_err(|_| "key")?;
    auth.set_sensitive(true);
    request.headers_mut().insert("authorization", auth);
    Ok(request)
}

async fn open(provider: Provider, key: &[u8]) -> VoiceResult<Socket> {
    let config = WebSocketConfig::default()
        .max_frame_size(Some(256 * 1024))
        .max_message_size(Some(256 * 1024));
    let (mut socket, _) = connect_async_with_config(handshake(provider, key)?, Some(config), true)
        .await
        .map_err(|err| {
            if let tungstenite::Error::Http(r) = err {
                match r.status().as_u16() {
                    401 | 403 => "key",
                    429 => "quota",
                    _ => "provider",
                }
            } else {
                "network"
            }
        })?;
    if provider == Provider::OpenAi {
        initialize(&mut socket).await?;
    }
    Ok(socket)
}

async fn read<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
) -> VoiceResult<Value> {
    loop {
        match socket.next().await {
            Some(Ok(Message::Text(text))) => {
                return serde_json::from_str(&text).map_err(|_| "protocol");
            }
            Some(Ok(Message::Ping(_) | Message::Pong(_))) => {}
            _ => return Err("network"),
        }
    }
}

async fn write<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
    msg: Message,
) -> VoiceResult<()> {
    timeout(Duration::from_secs(3), socket.send(msg))
        .await
        .map_err(|_| "timeout")?
        .map_err(|_| "network")
}

pub(super) async fn initialize<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
) -> VoiceResult<()> {
    write(socket, Message::text(protocol::configure().to_string())).await?;
    for _ in 0..8 {
        let msg = read(socket).await?;
        match msg["type"].as_str() {
            Some("session.updated") => {
                let input = &msg["session"]["audio"]["input"];
                if input["transcription"]["model"] != protocol::LIVE
                    || !input["turn_detection"].is_null()
                {
                    return Err("protocol");
                }
                return Ok(());
            }
            Some("error") => return Err(protocol::failure(&msg)),
            _ => {}
        }
    }
    Err("protocol")
}

// Deepgram's final `Metadata` message ends the stream even when the last word was already final.
// Open a new connection only for an explicit paragraph break.
pub(super) async fn recognize(
    provider: Provider,
    key: &[u8],
    rx: &mut Receiver<Packet>,
    out: &mut Output,
) -> VoiceResult<()> {
    let mut cancelled = out.cancel.clone();
    out.check()?;
    tokio::select! {
        biased;
        _=cancelled.changed()=>Err("cancel"),
        result=async {
            let mut socket=timeout(Duration::from_secs(7),open(provider,key)).await.map_err(|_|"timeout")??;
            loop {
                out.check()?;
                if !turns(&mut socket,provider,rx,out).await? {return Ok(());}
                if provider!=Provider::Deepgram {return Err("protocol")}
                socket=timeout(Duration::from_secs(7),open(provider,key)).await.map_err(|_|"timeout")??;
            }
        }=>result,
    }
}

// Keep a short lead-in for quiet consonants. Skip silence and turns shorter than the provider
// minimum.
#[derive(Default)]
struct Audio {
    bytes: Vec<u8>,
    voiced: bool,
    frames: u32,
    sent: bool,
}
impl Audio {
    fn push(&mut self, frame: sound::Frame, provider: Provider) -> Option<Message> {
        self.frames += 1;
        self.voiced |= super::audible(&frame);
        if !self.voiced && self.bytes.len() >= sound::SAMPLES * 2 * 12 {
            self.bytes.drain(..sound::SAMPLES * 2);
        }
        for sample in frame {
            self.bytes.extend_from_slice(&sample.to_le_bytes());
        }
        if self.frames < super::MIN_FRAMES || !self.voiced {
            return None;
        }
        self.sent = true;
        let message = if provider == Provider::OpenAi {
            Message::text(protocol::append(&self.bytes).to_string())
        } else {
            Message::binary(self.bytes.clone())
        };
        self.bytes.clear();
        Some(message)
    }
}

pub(super) async fn turns<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
    provider: Provider,
    rx: &mut Receiver<Packet>,
    out: &mut Output,
) -> VoiceResult<bool> {
    let mut ordered = Ordered::default();
    let mut turn = DeepgramTurn::default();
    let result = exchange(socket, provider, rx, out, &mut ordered, &mut turn).await;
    if result.is_err() {
        if turn.heard().trim().is_empty() { ordered.recover(out) } else { out.recover(&[turn.heard()]) }
    }
    result
}

async fn exchange<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
    provider: Provider,
    rx: &mut Receiver<Packet>,
    out: &mut Output,
    ordered: &mut Ordered,
    turn: &mut DeepgramTurn,
) -> VoiceResult<bool> {
    let mut audio = Audio::default();
    let mut boundary = None;
    let mut ended = false;
    let mut cutoff = None;
    loop {
        out.check()?;
        if ordered.deliver(out)? {
            let _ = timeout(Duration::from_millis(100), socket.close(None)).await;
            return Ok(false);
        }
        if let Some(more) = boundary
            && cutoff.is_none()
            && ordered.can_commit()
        {
            let sent = audio.sent;
            if sent {
                let request = if provider == Provider::OpenAi {
                    json!({"type":"input_audio_buffer.commit"})
                } else {
                    json!({"type":"CloseStream"})
                };
                write(socket, Message::text(request.to_string())).await?;
            }
            if provider == Provider::OpenAi {
                ordered.commit(sent, more)?;
                ended = !more;
            } else if sent {
                turn.finish();
                cutoff = Some(tokio::time::Instant::now() + Duration::from_secs(6));
            } else {
                out.complete(String::new(), more)?;
                if !more {
                    return Ok(false);
                }
            }
            audio = Audio::default();
            if cutoff.is_none() {
                boundary = None;
            }
            continue;
        }
        let deadline = cutoff.unwrap_or_else(|| ordered.deadline());
        tokio::select! {
            _=tokio::time::sleep_until(deadline)=>return Err("timeout"),
            msg=read(socket)=>{
                let msg=msg?;
                if provider==Provider::OpenAi{
                    ordered.event(&msg,out)?;
                }else {
                    match turn.event(&msg)?{
                      Response::Ignore=>{},
                      Response::Preview(text)=>out.preview(text)?,
                      Response::Done(text)=>{
                        let more=boundary.ok_or("protocol")?;
                        out.complete(text,more)?;
                        return Ok(more);
                      }
                    }
                }
            },
            packet=rx.recv(),if !ended&&boundary.is_none()=>match packet.ok_or("cancel")?{
                Packet::Audio(frame)=>{
                    if let Some(message)=audio.push(frame,provider){write(socket,message).await?;}
                },
                Packet::Boundary(more)=>boundary=Some(more),
            }
        }
    }
}

#[test]
fn providers_only_use_expected_hosts_with_redacted_headers() {
    for (provider, host) in [
        (Provider::OpenAi, "api.openai.com"),
        (Provider::Deepgram, "api.deepgram.com"),
    ] {
        let request = handshake(provider, b"synthetic-dummy-key").unwrap();
        assert_eq!(request.uri().host(), Some(host));
        assert_eq!(request.uri().scheme_str(), Some("wss"));
        assert!(!format!("{request:?}").contains("synthetic-dummy-key"));
    }
    assert!(handshake(Provider::Local, b"synthetic-dummy-key").is_err());
    assert!(handshake(Provider::OpenAi, b"synthetic-dummy-key\r\n").is_err());
}
