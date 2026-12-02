<p align="center">
  <img src="public/icons/liquid-glass-192.png" width="88" height="88" alt="Entrain app icon">
</p>

# Entrain

[![Release](https://img.shields.io/github/v/release/jerryj6/entrain-protocol-pwa?style=flat-square&label=Release)](https://github.com/jerryj6/entrain-protocol-pwa/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/jerryj6/entrain-protocol-pwa/build.yml?style=flat-square&label=Build)](https://github.com/jerryj6/entrain-protocol-pwa/actions/workflows/build.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-PWA-3178C6?style=flat-square)](https://entrain-protocol.onrender.com/)

An iPhone-first audio PWA: a sawtooth instrument, live brown noise, and a shuffled music library with optional 16 Hz amplitude modulation. Three tabs, a continuous volume control, and a fixed, system-themed liquid-glass interface.

**[Open Entrain on Render](https://entrain-protocol.onrender.com/)** · [Music sources](docs/MUSIC.md) · [Report an issue](https://github.com/jerryj6/entrain-protocol-pwa/issues)

## Screenshots

<p>
  <img src="docs/screenshots/entrain.png" width="240" alt="Entrain: sawtooth preview, frequency control, and playback button">
  <img src="docs/screenshots/focus.png" width="240" alt="Focus: brown-noise waveform and continuous volume slider">
  <img src="docs/screenshots/music.png" width="240" alt="Music: waveform, track information, shuffle advance, and 16 Hz AM toggle">
</p>

Actual browser captures at a 440 × 956 CSS-pixel mobile viewport, not device mockups. [Dark-mode screenshot](docs/screenshots/focus-dark.png). Native iOS status-bar effects are not reproduced in these captures.

## What it does

| Tab | Sound | Controls |
| --- | --- | --- |
| Entrain | Live 15–20 Hz sawtooth, selected in 0.5 Hz increments | Frequency, start, stationary fixation point, close |
| Focus | Continuously synthesized brown noise; no recording or audio loop | Continuous volume with Quiet / Medium / Loud shortcuts, play / pause |
| Music | 26 CC0 recordings, about 89½ minutes across ambient, piano, electronic, and lo-fi | Continuous volume, play / pause, next track, optional live 16 Hz AM |

Music shuffles without an immediate repeat at the queue boundary. AM works on every track; toggling it does not replace the song, reload its file, or reset playback. Switching tabs stops the previous sound.

The interface includes system light/dark themes, WebGL glass materials, browser-supported haptics, and a screen wake-lock request during Entrain. It is designed primarily for portrait iPhone Pro Max-sized viewports.

## Audio and research boundaries

The Entrain `/x/ protocol` label describes the project's informal source inspiration. It is not a validated medical protocol, and this app does not establish psychic abilities or cognitive enhancement. The fixation point is stationary, not a strobe. A phone speaker's reproduction of very low frequencies depends on the hardware; a waveform on screen is not a measurement of sound pressure at your ears.

Music AM is informed by [Woods et al., *Communications Biology* (2024)](https://www.nature.com/articles/s42003-024-07026-3). Experiment 4 used modulation in the 200–1000 Hz band and tracks composed at 120 BPM. This implementation is **not an experimental replication**: most library tracks retain other tempos, their musical beats need not align with 16 Hz, and the engineering depth is not a reproduced published treatment dose. Neither this catalog nor its genre choices were validated by that study. The paper's results do not establish a universal focus benefit.

Implementation details:

- A linear-phase FIR isolates the 200–1000 Hz band. A matched delay keeps it aligned with the rest of the signal.
- An AudioWorklet applies a 16 Hz sinusoidal multiplier to that band, with a smooth toggle, level compensation, and per-track headroom profiles.
- Both stereo channels receive the same modulation. This is **amplitude modulation, not binaural beats**.
- Entrain's preview is a mathematical sawtooth. Focus and Music use sampled audio summaries while playing and animated previews while idle; they are not calibrated oscilloscopes. Idle animation does not mean audio is playing.

Use a comfortable listening volume and stop if the sound is unpleasant. Slider positions do not represent calibrated decibels.

## Run locally

Use Node.js **22.23.2** (also recorded in `.node-version`) and npm **11.19.0**.

```sh
git clone https://github.com/jerryj6/entrain-protocol-pwa.git
cd entrain-protocol-pwa
npm ci --ignore-scripts
npm run dev
```

No API keys, account, database, Docker, or application backend are required. Open the local URL printed by Vite.

```sh
npm run typecheck
npm run build
npm run preview
```

The production build is written to `dist/`; preview serves it at `http://127.0.0.1:4173`. AudioWorklet, service-worker, and related APIs require HTTPS or localhost. An ordinary HTTP LAN address is not equivalent to localhost on an iPhone.

## Install on iPhone

Open the [live app](https://entrain-protocol.onrender.com/) in Safari, then use **Share → Add to Home Screen**. Start audio with a tap.

Media Session metadata and controls are supplied where supported. Lock-screen / Dynamic Island presentation and uninterrupted background playback depend on iOS and its browser audio policies; installation does not create a native Live Activity or guarantee background operation.

The service worker prefers live network content and checks for updates when the app returns to the foreground. If the installed app looks stale, stop playback and close/reopen it while online. Music files are streamed rather than pre-cached for offline listening.

## Deploy

[`render.yaml`](render.yaml) defines a Render static site on `feat/full-build`:

- Build: `npm ci --ignore-scripts && npm run build`
- Publish directory: `dist`
- Client routes: rewrite to `/index.html`
- Security and cache headers: defined in the blueprint

Connect this repository in Render and deploy that branch. No secret environment variables are needed. The existing deployment is [entrain-protocol.onrender.com](https://entrain-protocol.onrender.com/).

The GitHub build workflow type-checks and builds pushes and pull requests. Before publishing audio changes, also verify playback, seek/pause, tab cancellation, AM toggles, and installed-PWA behavior. For rollback, redeploy the last verified commit in Render; avoid rewriting Git history as a deployment mechanism.

## Project layout

```text
src/app/             Routing and playback interaction
src/audio/           Audio graph, catalog, level profiles, shuffle, previews
src/ui/              Glass controls and waveform rendering
src/pwa/             Update and wake-lock handling
public/audio/        AudioWorklet synthesis and FIR implementation
public/music/        Bundled CC0 recordings and prepared source variants
scripts/             Audio preparation and signal-analysis utilities
docs/                Screenshots and music provenance
```

The optional audio utilities require FFmpeg plus Python with NumPy and SciPy; they are not needed to run or build the app. `music-levels.py` measures headroom, `music-previews.mjs` regenerates idle previews, and `prepare-music.py` / `check-music.py` produce and inspect reference renders. Generated wet reference files are not required by the live AM engine.

## Privacy, contributions, and licensing

The app has no account system, analytics SDK, or session-history database. Audio synthesis and modulation run in the browser. Hosting providers still receive ordinary asset requests; this is not a claim of anonymous networking.

Bug reports should include device, iOS/browser version, browser vs installed-PWA mode, tab, and reproduction steps. For changes, run the build checks and include before/after screenshots for UI work. Please do not include private recordings, credentials, or unsupported efficacy claims in issues or pull requests.

**Public source, no reuse license yet.** No additional reuse license is granted for the original project code or artwork. See [LICENSE.md](LICENSE.md). The music's separate CC0 terms and third-party dependency licenses remain applicable. This project is not affiliated with Apple or Brain.fm.
