# GENX 3D AMP

An interactive monochrome & neon Web Audio amplifier, multi-track song merger, frosted glass player, and Three.js 3D audio-reactive stage running locally with Vite, React, TypeScript, and Three.js.

## Features

- **Web Audio Amplifier & Merger Console**: Preamp gain, 4x oversampled tube saturation, sub-bass boost, 7-band equalizer (`60Hz`–`14kHz`), mid/side stereo widener, dynamics limiter, A/B crossfader, live signal scope, and offline stereo `.wav` mixdown export.
- **2–4 Simultaneous Decks + Mix Styles**: Layer local audio files (`.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`, `.aac`), folder scans, microphone/line-in, built-in studio stems, live browser tab audio (`getDisplayMedia`), and full-length streams with presets (`Club Blend`, `Lo-Fi Warmth`, `Bass Drop`, `Vocal Focus`, `Auto Crossfade`).
- **Frosted Glass Player & Dynamic Island**: Morphing top-center Dynamic Island with live spectrum meter, built-in transport controls, active song display, quick amp sliders, 3D model switcher, and 5 neon accent themes (`Mono`, `Cyan`, `Violet`, `Emerald`, `Crimson`).
- **Interactive 3D Models (Three.js)**: `Stone Vault`, `Cavern Relic`, `3D Amp Rig`, `Ferrofluid`, `Terrain`, `Chrome Rings`, and `Lattice` with drag-to-orbit, scroll-to-zoom, and audio-reactive lighting.
- **Stream Search & Persistent Backup Storage**: Live full-length search via Audius (`api.audius.co`), Spotify/Apple Music/SoundCloud/JioSaavn stream links, and automatic `localStorage` backup persistence plus JSON export/restore.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.
