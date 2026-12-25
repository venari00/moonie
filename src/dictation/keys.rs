//! Windows protects saved API keys for the current user and provider. The host returns key
//! status, not the key, to the page.
use super::{Provider, VoiceResult};
use crate::store::Settings;
use base64::{Engine, engine::general_purpose::STANDARD};
use windows::Win32::{Foundation::*, Security::Cryptography::*};
use zeroize::Zeroizing;

pub(super) fn valid(value: &[u8]) -> bool {
    (12..=1024).contains(&value.len()) && value.iter().all(u8::is_ascii_graphic)
}
/// Reject key formats associated with a different provider before attempting a connection.
fn valid_for(provider: Provider, value: &[u8]) -> bool {
    valid(value)
        && match provider {
            Provider::Local => false,
            Provider::Deepgram => !value.starts_with(b"sk-"),
            Provider::OpenAi => value.starts_with(b"sk-") && !value.starts_with(b"sk-ant-") && !value.starts_with(b"sk-or-"),
        }
}
fn domain(provider: Provider) -> &'static [u8] {
    match provider {
        Provider::OpenAi => b"Moonie dictation v1\nopenai",
        _ => b"Moonie dictation v1\ndeepgram",
    }
}
fn blob(bytes: &[u8]) -> CRYPT_INTEGER_BLOB {
    CRYPT_INTEGER_BLOB { cbData: bytes.len() as u32, pbData: bytes.as_ptr().cast_mut() }
}
/// Use the current user's DPAPI context without showing a prompt.
fn transform(bytes: &[u8], entropy: &[u8], decrypt: bool) -> Option<Zeroizing<Vec<u8>>> {
    if bytes.is_empty() || bytes.len() > 16384 {
        return None;
    }
    let (source, entropy) = (blob(bytes), blob(entropy));
    let mut out = CRYPT_INTEGER_BLOB::default();
    // SAFETY: both inputs outlive the call and are only read. The output is a
    // fresh allocation, copied once, cleared and freed here.
    unsafe {
        if decrypt {
            CryptUnprotectData(&source, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out).ok()?;
        } else {
            CryptProtectData(&source, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out).ok()?;
        }
        if out.pbData.is_null() {
            return None;
        }
        let data = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
        let value = Zeroizing::new(data.to_vec());
        for byte in data {
            std::ptr::write_volatile(byte, 0);
        }
        LocalFree(Some(HLOCAL(out.pbData.cast())));
        Some(value)
    }
}
fn slot(settings: &mut Settings, provider: Provider) -> &mut Option<String> {
    if provider == Provider::OpenAi { &mut settings.openai } else { &mut settings.deepgram }
}
/// Use the saved provider; otherwise prefer the local model and fall back to OpenAI.
pub fn chosen(settings: &Settings) -> Provider {
    settings.provider.unwrap_or_else(|| if super::model() { Provider::Local } else { Provider::OpenAi })
}
/// An empty value clears the key. Invalid format or encryption failure leaves the saved key
/// unchanged.
pub fn save(settings: &mut Settings, provider: Provider, key: &str) -> bool {
    let key = key.trim();
    if key.is_empty() {
        *slot(settings, provider) = None;
        return true;
    }
    if !valid_for(provider, key.as_bytes()) {
        return false;
    }
    let Some(sealed) = transform(key.as_bytes(), domain(provider), false) else { return false };
    *slot(settings, provider) = Some(STANDARD.encode(&*sealed));
    true
}
pub fn open(settings: &Settings, provider: Provider) -> VoiceResult<Zeroizing<Vec<u8>>> {
    let sealed = match provider {
        Provider::Local => return if super::model() { Ok(Zeroizing::default()) } else { Err("missing") },
        Provider::OpenAi => settings.openai.as_ref(),
        Provider::Deepgram => settings.deepgram.as_ref(),
    };
    sealed
        .and_then(|text| STANDARD.decode(text).ok())
        .and_then(|bytes| transform(&bytes, domain(provider), true))
        .filter(|key| valid_for(provider, key))
        .ok_or("key")
}

#[test]
fn keys_are_sealed_per_provider() {
    let mut settings = Settings::default();
    assert!(!save(&mut settings, Provider::OpenAi, "sk-ant-synthetic-key"));
    assert!(!save(&mut settings, Provider::OpenAi, "0123456789abcdef"));
    assert!(!save(&mut settings, Provider::Deepgram, "sk-synthetic-key"));
    assert!(save(&mut settings, Provider::OpenAi, " sk-synthetic-key\n"));
    assert!(!settings.openai.as_ref().unwrap().contains("synthetic"));
    assert_eq!(open(&settings, Provider::OpenAi).unwrap().as_slice(), b"sk-synthetic-key");
    settings.deepgram = settings.openai.clone();
    assert_eq!(open(&settings, Provider::Deepgram).err(), Some("key"));
    assert!(save(&mut settings, Provider::OpenAi, ""));
    assert_eq!(settings.openai, None);
}
