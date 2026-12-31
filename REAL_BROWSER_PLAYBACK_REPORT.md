# Real Browser Playback Report — VibeStream

> **Honesty Policy:** API HTTP `200`, `embeddable: true`, and embed HTML checks **do NOT prove real audio/video playback inside every browser**. This report strictly separates automated checks verified in this CLI session from manual real-browser playback verification.

## 1. Automated Checks Verified (This Session)
- **iTunes Search API (`limit=20`, original-first sorting):** `20 / 20` returned valid JSON + 30s preview URLs (`18 / 20` exact original studio track; `Chaiyya Chaiyya` returned DJ cover, `Hood Talk` not in iTunes catalog).
- **Audius Public API (`api.audius.co`):** `4 / 20` strict identity matches (`Flowers`, `Tum Hi Ho`, `Brown Munde`, `Excuses`); CORS `access-control-allow-origin: *` verified; `HTTP 206` mirror probe active.
- **YouTube Data API v3 + Embed HTML Probe (`Referer: https://simplemusic-app.netlify.app/`):**
  - `20 / 20` returned `embeddable: true` candidates with **no** `PLAYABILITY_ERROR_CODE_*` errors when `Referer` is sent.
  - Without `Referer`, YouTube returns `PLAYABILITY_ERROR_CODE_EMBEDDER_IDENTITY_MISSING_REFERRER` (`Error 153`).
  - Manual `<iframe>` creation with `referrerpolicy="strict-origin-when-cross-origin"` before DOM insertion eliminates the Error `153` initialization race.
- **Production Build:** `npm run build` succeeds cleanly.

## 2. Real Browser Playback Matrix (Requires Live Device Verification)
| Browser / Platform | Status | Notes / Known Behavior |
| --- | --- | --- |
| **Desktop Chrome** | *Pending manual test* | Verify inline video slot in `AudioPlayer.jsx`, `WavyTimeline` sync, `seekTo`, `volume/mute`, `ENDED` auto-advance, and `MAX_AUTO_SKIPS = 2`. |
| **Desktop Firefox** | *Pending manual test* | Confirm `strict-origin-when-cross-origin` referrer header is preserved on YouTube iframe and Autoplay policies don't block start. |
| **Android Chrome** | *Pending manual test* | Test inline mobile video slot, minimized corner chip (`156×88`), `playsinline`, and Media Session controls. |
| **iOS Safari / PWA** | *Pending manual test* | Note: iOS Safari may pause embedded YouTube iframes on screen lock/app switch and locks `HTMLAudioElement.volume` to hardware buttons (`audio.muted` handles Mute). |

## 3. Manual Per-Track Checklist
For each of the 20 benchmark tracks in `MAINSTREAM_COVERAGE_V2.md`, confirm inside each target browser:
1. Search returns clean catalog results (and auto-triggers YouTube if catalog misses title, e.g. `Hood Talk — Yung DSA`).
2. Selecting **`Full`** checks strict Audius first → falls back to inline YouTube video → falls back to honest `30s` preview.
3. Video initializes inside the album-cover slot (not a blocking popup) with no `Error 153` or unrelated track skips.
4. `MiniPlayer`, `WavyTimeline`, play/pause, seek, and volume/mute stay synced with the active provider.
5. Minimizing shrinks cleanly to the corner chip without reloading or pausing the song.
6. Only one audio source plays at a time (starting native audio closes YouTube; opening YouTube pauses `<audio>`).
