# YouTube Localhost Playback Diagnostics

> **Date:** 2027-01-01  
> **Scope:** 20 official/top-ranked music videos tested with `enablejsapi=1`, matching `origin`, and `Referer` header across `http://localhost:5173/`, `https://simplemusic-app.netlify.app/`, and `http://127.0.0.1:5173/`.

## 1. Confirmed Root Cause
YouTube's embed endpoint returned **`UNPLAYABLE`** on **16 / 20** official videos when the `Referer` / `origin` was **`http://127.0.0.1:5173/`** (raw IPv4 address), while returning **zero playability errors (`20 / 20 OK`)** for the **exact same video IDs** on:
- **`http://localhost:5173/`** (`20 / 20`)
- **`https://simplemusic-app.netlify.app/`** (`20 / 20`)

Note: Earlier `http://192.168.1.5:5173/` also returned `UNPLAYABLE` across all 4 tested tracks (`D72IGt5CYl4`, `plnfIj7dkJE`, `BjL7AuPsmEk`, `fHI8X4OXluQ`).

**Summary:**
- `http://localhost:5173/` → **`20 / 20 OK`**
- `https://simplemusic-app.netlify.app/` → **`20 / 20 OK`**
- `http://127.0.0.1:5173/` → **`4 / 20 OK`** (only `Kesariya`, `Apna Bana Le`, `Pasoori Acoustic`, and `Lover` passed!)

*Honesty note:* These are verified YouTube embed HTML playability checks, not automated real-browser playback sessions across Desktop Chrome/Firefox/Android/iOS. Confirm live audio/video start directly in your browser on `http://localhost:5173/` and `https://simplemusic-app.netlify.app/`.

## 2. Full 20-Track Origin Comparison Table
| Track | Channel | Video ID | `localhost:5173` | `netlify.app` | `127.0.0.1:5173` |
| --- | --- | --- | --- | --- | --- |
| Blinding Lights | `TheWeekndVEVO` | `fHI8X4OXluQ` | **OK** | **OK** | `UNPLAYABLE` |
| Starboy | `The Weeknd - Topic` | `plnfIj7dkJE` | **OK** | **OK** | `UNPLAYABLE` |
| Shape of You | `Ed Sheeran` | `JGwWNGJdvx8` | **OK** | **OK** | `UNPLAYABLE` |
| Levitating | `Dua Lipa` | `TUVcZfQe-Kw` | **OK** | **OK** | `UNPLAYABLE` |
| As It Was | `HarryStylesVEVO` | `H5v3kku4y6Q` | **OK** | **OK** | `UNPLAYABLE` |
| Flowers | `MileyCyrusVEVO` | `G7KNmW9a75Y` | **OK** | **OK** | `UNPLAYABLE` |
| Stay | `The Kid LAROI - Topic` | `rkYlZnIbe2E` | **OK** | **OK** | `UNPLAYABLE` |
| Believer | `Imagine Dragons - Topic` | `3uSfERhxvlg` | **OK** | **OK** | `UNPLAYABLE` |
| One More Time | `Daft Punk` | `A2VpR8HahKc` | **OK** | **OK** | `UNPLAYABLE` |
| HUMBLE. | `Kendrick Lamar - Topic` | `ov4WobPqoSA` | **OK** | **OK** | `UNPLAYABLE` |
| Tum Hi Ho | `Arijit Singh - Topic` | `BjL7AuPsmEk` | **OK** | **OK** | `UNPLAYABLE` |
| Kesariya | `Sony Music India` | `6mr4cYJ7yew` | **OK** | **OK** | **OK** |
| Chaleya | `T-Series` | `VAdGW7QDJiU` | **OK** | **OK** | `UNPLAYABLE` |
| Apna Bana Le | `Zee Music Company` | `u2NAuswnTKs` | **OK** | **OK** | **OK** |
| Chaiyya Chaiyya | `Sukhwinder Singh - Topic` | `9MX-QejdVaQ` | **OK** | **OK** | `UNPLAYABLE` |
| Pasoori | `Ali Sethi (Acoustic)` | `Gq5USxLsSBk` | **OK** | **OK** | **OK** |
| Brown Munde | `Release - Topic` | `YBTVJ_jWIGk` | **OK** | **OK** | `UNPLAYABLE` |
| Excuses | `Intense` | `vX2cDW8LUWk` | **OK** | **OK** | `UNPLAYABLE` |
| Lover | `Diljit Dosanjh` | `3K66ntQkJko` | **OK** | **OK** | **OK** |
| Hood Talk | `YUNG DSA` | `D72IGt5CYl4` | **OK** | **OK** | `UNPLAYABLE` |

## 3. Configuration & UI Updates
- **`vite.config.js`:** Documented `http://localhost:5173/` as the standard desktop development URL for YouTube embeds while preserving `host: true` (for mobile LAN layout testing) and existing `/api/itunes` + `/api/lrclib` proxies.
- **`src/components/YouTubeFallbackModal.jsx`:** Detects raw IPv4 hosts (`127.0.0.1`, `192.168.x.x`) and shows a clear message instead of auto-skipping into unrelated videos. Manually constructs `<iframe>` with `referrerpolicy="strict-origin-when-cross-origin"` before DOM insertion (eliminates Error `153` race).
- **Desktop Full Player layout (`src/components/AudioPlayer.jsx`, `src/screens/Player.jsx`, `src/styles/ytfallback.css`):**
  - **Restored** the circular vinyl visualizer (`<ProgressCircle />`) on the left inside `AudioPlayer.jsx` at all times.
  - **Moved** the inline YouTube video slot cleanly to the **right column (`right-player-body`)** in place of the static `SongCard` album art while YouTube is active.
  - Mobile Full Player keeps the inline video slot in place of the mobile album art; minimized mode docks to a sleek corner chip without reloading.
- **Production deployment note:** Add `VITE_YOUTUBE_API_KEY` as a GitHub Actions / Netlify build secret (never commit `.env`).
