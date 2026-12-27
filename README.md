**Language / Idioma:** English | [Leer en Español](README.es.md)

# Acustika

An ultra-lightweight desktop client for **YouTube Music** built in **Rust + Tauri v2 + WebView2**, featuring real Google account sign-in, bilingual UI (**English / Español**), audio-reactive 3D visualizers, synced lyrics, adblocking, and a Wi-Fi **Mobile Remote Control (PWA + QR)**.

Created by **Diego ([@0117DIEGO0117](https://github.com/0117DIEGO0117))**.

---

## Features

- **Native Rust Core (`Tauri v2` + `Edge WebView2`):** tiny desktop binary and lightweight Windows installer (~`2.5 MiB`) without bundling a duplicate Chromium or Node.js runtime.
- **Bilingual Live Switching (`English` / `Español`):** defaults to English with an instant language switcher in **Settings -> General** (plus a live `EN` / `ES` toggle on the Mobile Remote PWA).
- **Real Google Sign-In:** runs natively over `https://music.youtube.com` using system cookies while opening external sign-in/help links cleanly in your default browser.
- **Visual Styles & 8 Live Visualizers (`Ctrl + K` / `Shift + V`):**
  - **Main Window Themes:** **Liquid Glass** (default), **Crystal Transparent** (floating frosted dock), **Neon Aurora**, and **Classic**, paired with configurable glass opacity and adaptive album-art accent theming.
  - **Immersive Mode (`Shift + F` · `Alt + 1`):** spinning vinyl record, lyrics romanization, custom alignment, and reactive ambient backdrop.
  - **Liquid Stage (`Shift + L` · `Alt + 2`):** floating glass player with **Liquid Glass**, interactive **Water** ripples/caustics, and organic **Fluid** shaders, 3D queue carousel, wireframe clock, and 14 color themes.
  - **Depth 3D · Aurora (`Alt + 3`):** 3D camera path through depth-layered lyric phrases with audio-reactive aurora curtains.
  - **Paper Match-Cut (`Alt + 4`):** tactile paper grain pages with centered highlight words, switchable between **Match-Cut** and **Paragraph** reading styles and 3 paper palettes.
  - **iPod Studio 3D (`Alt + 5`):** interactive Click Wheel (volume wheel + playback controls), swappable anodized shells, vinyl Now Playing view, and a 16-band real-time FFT spectrum bar.
  - **Living Worlds (`Alt + 6`):** animated audio-reactive **Sunset** (sunflowers & horizon), **Midnight Sky** (moonlit shooting stars & fireflies), **Neon City** skyline, and **Album** palette scenes.
  - **iPhone LockScreen · Live (`Alt + 7`):** interactive iOS lock screen with expandable *Dynamic Island*, real-time clock & date, lyrics shown as live stacked notifications or on-cover typography, FFT media widget, volumetric reactive flashlight, and iPhone 3D / Fullscreen framing.
  - **Global Audio & EQ Access (`Alt + E`):** open the 5-band Equalizer and Audio FX overlay from any visualizer (`F8` / `Shift + F8` cycles views).
  - Smart **Song / Video** switcher pill and in-player video quality selector.
- **Audio FX & Smart Playback:**
  - **5-band Equalizer** with presets (*Flat*, *Bass Boost*, *Pop*, *Rock*, *Clear Vocal*, *Night Mode*) and **Dynamic Audio Compressor** powered by Web Audio.
  - Configurable **Crossfade**, **Skip silences**, **Skip disliked songs**, **Disable autoplay**, **Picture-in-Picture**, desktop track notifications, and custom **Audio output device** selection.
- **Desktop Options & Optional Classic Menu Bar:**
  - Hideable top menu bar (**Plugins · Options · View · Navigation · About**), **Always on top**, zoom controls (`Ctrl + +` / `-` / `0`), fullscreen (`F11`), custom start page, resume last played song on launch, Windows startup launch, and optional system tray minimize.
- **Built-In Adblocker:** JSON response pruning + fetch/XHR interception + automatic DOM ad skipper.
- **Synced Lyrics Engine (`Rust`):**
  - Parallel lyrics resolution fetched natively in Rust (`reqwest`, zero CORS restrictions) across **YouTube Music**, **LRCLib**, and **LyricsGenius**.
  - Synced lyrics tab inside the YouTube Music player plus word/phrase timing in visualizers.
- **Wi-Fi Mobile Remote (iPhone & Android):**
  - Built-in **Axum + WebSocket** server (`port 26540`) serving an installable mobile PWA.
  - Instant pairing via **QR code + 6-digit PIN + HS256 JWT** with adapter/IP selector.
  - Search YouTube Music, browse Home / Library / Playlists, manage the Up Next queue, adjust volume, inspect synced lyrics, and toggle PC Immersive Mode from your phone.
  - Automatic Windows Defender Firewall setup via the NSIS installer plus one-click UAC firewall diagnostics inside the QR modal.
- **Discord Rich Presence & Local API:** configurable Discord Application ID and local status endpoint on `127.0.0.1:9863`.

---

## Installation (Windows)

Download the latest release from [GitHub Releases](https://github.com/0117DIEGO0117/ACUSTIKA/releases):

- **`Acustika_<version>_x64-setup.exe`** — recommended Windows installer (also configures Windows Firewall rules for Mobile Remote).
- **`acustika.exe`** — standalone portable executable.

Requires Windows 10/11 (Edge WebView2 Runtime is included by default on Windows 11 and modern Windows 10 builds).

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + K` / `Shift + V` | Open Appearances & Commands Palette |
| `F8` / `Shift + F8` | Cycle Next / Previous Visualizer |
| `Alt + E` | Open 5-band Equalizer & Audio FX |
| `Alt + 0` | Return to Standard YouTube Music |
| `Shift + F` / `Alt + 1` | Immersive Mode |
| `Shift + L` / `Alt + 2` | Liquid Stage |
| `Alt + 3` | Depth 3D · Aurora |
| `Alt + 4` | Paper Match-Cut |
| `Alt + 5` | iPod Studio 3D |
| `Alt + 6` | Living Worlds (Sunset / Night / City) |
| `Alt + 7` | iPhone LockScreen · Live |
| `F11` | Toggle Fullscreen |

---

## Project Structure

```text
acustika/
├── bridge/                     # Injected WebView2 frontend (TypeScript + SolidJS)
│   ├── config/defaults.ts      # Default config schema and app metadata
│   ├── core/                   # Tauri IPC, adblocker, player bridge & YTM parsers
│   ├── features/               # Scene visualizers, Liquid Stage, Immersive Mode & modals
│   ├── utils/                  # LRC phrase timing, palette extraction & romanization
│   ├── i18n.ts                 # Reactive EN / ES translation helper
│   └── main.tsx                # Bridge entry point and playback lifecycle
├── src-tauri/                  # Native Rust backend
│   ├── src/
│   │   ├── lib.rs              # Main window, WebView2 setup, system tray & navigation
│   │   ├── commands.rs         # Tauri IPC command handlers
│   │   ├── config.rs           # Typed config schema, migrations & JSON persistence (%APPDATA%)
│   │   ├── lyrics.rs           # Native YTMusic / LRCLib / LyricsGenius HTTP clients
│   │   ├── mobile_remote.rs    # Axum + WebSocket server, JWT auth, QR SVG & LAN picker
│   │   ├── firewall.rs         # Windows Defender Firewall inspection & UAC helper
│   │   └── discord.rs          # Named-pipe client for Discord Rich Presence
│   ├── web/mobile-app.html     # Bilingual PWA served to mobile devices
│   ├── capabilities/           # Strict Tauri ACL permissions for https://music.youtube.com/*
│   └── nsis/hooks.nsh          # NSIS installer hooks (Windows Firewall rules)
└── brand/                      # Vector brand logo and PNG icon assets
```

---

## Building from Source (Windows)

### Prerequisites

- [Node.js](https://nodejs.org/) >= 20 and `pnpm`
- [Rust](https://www.rust-lang.org/tools/install) (`stable-x86_64-pc-windows-msvc`)
- Visual Studio 2022 Build Tools (**Desktop development with C++** workload)
- Microsoft Edge WebView2 Runtime

### Commands

```bash
# Install JS dependencies & build the injected WebView bridge
pnpm install
pnpm build:bridge

# Run TypeScript type checks
pnpm typecheck

# Format check & Clippy lints for Rust
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Run Rust unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Start in development mode
pnpm dev

# Build release executable + Windows NSIS installer
pnpm build
```

Built installers are written to `src-tauri/target/release/bundle/nsis/`.

---

## License

Created by **Diego ([@0117DIEGO0117](https://github.com/0117DIEGO0117))** · Licensed under the [MIT License](./LICENSE).
