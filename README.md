# Moonie

<img src="https://raw.githubusercontent.com/venari00/moonie/main/docs/moonie-santa-wave.png" alt="Moonie waving in a Santa hat" width="260" align="right">

Moonie is a Windows desktop companion with media controls, synchronized lyrics and dictation. A small bat sits above your applications; its dock opens when needed and the rest of the desktop remains clickable.

The host is written in Rust using Win32. WebView2 renders the interface through DirectComposition.

## Controls

- Right-click Moonie to open or close the media dock.
- Left-click Moonie or press Alt+D to start or stop dictation when enabled.
- Drag Moonie to move her. Her position is saved between sessions.
- Settings are available from the button beneath her or the system tray. Enable interactions and adjust sassiness to control her occasional comments.

The dock follows the active Windows media session. Pin a source to keep controlling that player. Click the artist to open or close the source application.

Click the dock to give it keyboard focus. Clicking elsewhere releases it.

| Key | Action |
| --- | --- |
| Space or K | Play or pause |
| Left or J | Seek back 10 seconds |
| Right or L | Seek forward 10 seconds |
| Up | Louder |
| Down | Quieter |
| Shift+P or Ctrl+Left | Previous track |
| Shift+N or Ctrl+Right | Next track |

Playback controls and track information depend on what the source application exposes to Windows.

## Dictation

Enable dictation in settings and select Local, OpenAI or Deepgram. The shortcut is configurable. Moonie inserts the result into the field that had focus at the start of recording, provided it still has focus. Moonie attempts to restore the previous clipboard after a confirmed paste. If insertion is refused, the result is automatically copied to the clipboard, replacing its contents. If insertion cannot be confirmed, Moonie does not repeat it; the result remains available for manual copying. Moonie requests that Windows exclude clipboard entries containing transcripts from clipboard history and cloud synchronization. Other local applications can still read them. Moonie does not submit the text.

Local transcription runs on the CPU and requires the separately obtained model `parakeet-unified-en-0.6b-Q8_0.gguf` (731,357,568 bytes). Place it in a `models` directory beside the executable or under `%LOCALAPPDATA%\Moonie`, or set `MOONIE_MODEL_DIR` to its directory. The digest is checked before loading. Local transcription on x86-64 requires AVX2, FMA, F16C and SSE4.2. OpenAI and Deepgram require internet access and the corresponding API key.

## Settings and data

Moonie stores settings, placement, lyrics, genres and cached site icons in `%LOCALAPPDATA%\Moonie`. Use `MOONIE_HOME` to select another data directory. Saved API keys are protected by Windows DPAPI for the current account.

LRCLIB receives track metadata when lyrics are requested. Online genre lookup is off by default. When enabled, Apple receives the song title and artist after three seconds of playback, along with the connection's public IP address. Moonie uses media metadata, source, title and duration to identify songs, restricting lookups to tracks between 30 seconds and 20 minutes. These rules reduce but do not eliminate lookups for non-music content. Only the selected genre is cached locally, with a 365-day lifetime for matches and 14 days for unsuccessful matches. Moonie does not obtain artwork, previews or music from Apple. DuckDuckGo's icon service receives the hostname for website icons. OpenAI or Deepgram receives audio only when selected for dictation. Local transcription processes audio on the computer.

## Building

Install Node.js 22, Rust, the Visual Studio C++ build tools and Windows SDK. The installed app requires the Microsoft Edge WebView2 Runtime.

In a Developer PowerShell:

```powershell
Set-Location ui
npm ci
npm run build
Set-Location ..

$env:RUSTFLAGS = '-C target-feature=+crt-static'
cargo build --release
```

The executable is written to `target\release\moonie.exe` unless `CARGO_TARGET_DIR` is set. The interface and artwork are embedded in the executable. A separate language model is not bundled.

## Tests

Build the interface first, then run `cargo test`. For isolated development runs, `MOONIE_HOME` selects a separate directory. In debug builds, `MOONIE_BACKGROUND=hidden` starts a copy without a visible or clickable window.

## License

MIT. Dependency notices and terms are in `THIRD-PARTY.txt`.
