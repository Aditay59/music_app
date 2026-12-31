<div align="center">

<img src="public/logo.svg" alt="VibeStream Logo" width="76" height="76" />

# VibeStream

**Modern Music Discovery, Synced Lyrics & Offline Local Library — built with React + Vite.**

[![CI/CD](https://github.com/Aditay59/music_app/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/Aditay59/music_app/actions/workflows/ci-cd.yml)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-4-646CFF?style=flat-square&logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Installable-1DB954?style=flat-square)
![Netlify](https://img.shields.io/badge/Deploy-Netlify-00C7B7?style=flat-square&logo=netlify&logoColor=white)

</div>

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/library-mobile.png" alt="VibeStream Library on iPhone" width="270" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/screenshots/player-mobile.jpg" alt="VibeStream Now Playing Player on iPhone" width="270" />
</p>

<p align="center">
  <em>Home Screen PWA on iPhone — Library &amp; Full-Screen Vinyl Now Playing</em>
</p>

---

## Highlights

- **Unified Free Search (Zero API Keys Required)** — Searches **iTunes** (`30s Preview` mainstream hits with HD artwork) and **Audius** (`Full Songs · Free`, zero ads) together in one clean view.
- **Interactive Vinyl Player & Wavy Timeline** — Spin or drag the circular vinyl/ring like a turntable to seek, paired with a smooth audio-reactive wavy timeline and persistent **Mini-Player** across tabs.
- **Live Synced Lyrics** — Apple Music-style synced LRC lyrics powered by **LRCLIB**, with automatic chorus alignment for 30s previews plus tap-a-line / nudge offset saved per track.
- **Infinity Autoplay** — Automatically queues similar tracks when Up Next ends so playback never stops unexpectedly.
- **Local Music Library (Persists Offline)** — Drop individual MP3/M4A/FLAC files or whole folders. VibeStream extracts embedded album art & tags right in the browser and stores audio in **IndexedDB** so playlists survive refreshes.
- **Custom Playlists & Drag-to-Reorder** — Create, rename, and delete playlists; reorder tracks via grip handle on desktop or **press-and-hold** on mobile.
- **Installable PWA & Hardware Controls** — Add to Home Screen on iOS/Android with proper safe-area support, plus **Media Session API** integration for AirPods, Control Center, and Lock Screen controls.
- **Optional Spotify PKCE Auth** — Still supports connecting a Spotify Premium account via Authorization Code + PKCE.

---

## Tech Stack

| Layer | Tools |
| :--- | :--- |
| Frontend | React 18, Vite 4, React Router 6 |
| Music & Lyrics | Apple iTunes Search API, Audius API, LRCLIB |
| Storage | IndexedDB (local audio & covers), `localStorage` (playlists, preferences, sync offsets) |
| Deployment | GitHub Actions CI/CD → Netlify + Serverless Function (`netlify/functions/itunes.js`) |

> **Why a serverless proxy?** On iOS Safari, direct requests to `itunes.apple.com` with a mobile User-Agent are redirected (`301`) to `musics://` (Apple Music app). `vite.config.js` (dev) and `netlify/functions/itunes.js` (production) proxy requests cleanly with standard JSON responses.

---

## Quick Start

```bash
git clone https://github.com/Aditay59/music_app.git
cd music_app
npm install
npm run dev
```

App starts at **`http://127.0.0.1:5173`** (and exposes your LAN IP for testing on phones over Wi-Fi).

### Environment Variables (Optional)

Free Mode works with **zero configuration**. To enable Spotify login, copy `.env.example` to `.env`:

```env
VITE_SPOTIFY_CLIENT_ID=your_spotify_client_id
VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173
```

---

## CI/CD & Deployment

Merging into `main` triggers [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml):
- **Pull Requests to `main`** → Runs CI (`npm ci` + `npm run build`).
- **Push / Merge to `main`** → Runs CI and deploys `dist/` + `netlify/functions/` to **Netlify** automatically.

Required GitHub repository secrets (**Settings → Secrets and variables → Actions**):
- `NETLIFY_AUTH_TOKEN`
- `NETLIFY_SITE_ID`
- *(Optional)* `VITE_SPOTIFY_CLIENT_ID`, `VITE_SPOTIFY_REDIRECT_URI`

---

## Keyboard Shortcuts (Desktop)

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `M` | Mute / Unmute |
| `←` / `→` | Seek −5s / +5s |

---

<div align="center">
  Built with ♥ by <a href="https://github.com/Aditay59">Aditay59</a>
</div>
