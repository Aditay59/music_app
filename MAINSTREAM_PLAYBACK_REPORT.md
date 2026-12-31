# Mainstream Full-Length Playback Report — VibeStream

> **Date:** 2026-12-31  
> **Scope:** Live 20-track benchmark (10 mainstream international + 10 Indian/Desi tracks) across **iTunes Search API**, **Audius Public API**, and **YouTube Data API v3 + Official Embed Probe** (`Referer: https://simplemusic-app.netlify.app/`).

---

## 1. Executive Summary

| Provider | Availability (20 tracks) | Exact Recording Match | Notes |
| --- | --- | --- | --- |
| **iTunes Search API** | **20 / 20** (30s preview only) | **15 / 20** exact original on `limit=6` | 3 variant picks (`Remix`, `Lofi Flip`, `Vocals Only`), 1 cover (`DJ Rajh Kapour`), 1 missing (`Hood Talk` returned `HOOD 06`). Previews are strictly **30 seconds**. |
| **Audius Public API** | **4 / 20** strict identity matches | **4 / 20** *(re-uploads, ±4s dur)* | `Flowers`, `Tum Hi Ho`, `Brown Munde`, `Excuses` matched strictly. Remaining **16 / 20** were missing or only remixes/edits/covers — correctly rejected. |
| **YouTube Data API v3 + Embed** | **20 / 20** (`embedCheck: ok` with `Referer`) | **19 / 20** before fix → **authoritative labels added** | Zero `PLAYABILITY_ERROR_CODE_*` errors when `Referer` is sent! Without `Referer`, YouTube returns `EMBEDDER_IDENTITY_MISSING_REFERRER` (`Error 153`). |

**Selected Playback Priority Chain (`src/services/playbackResolver.js`):**
1. **Audius full-length track** (strict title + artist + `±10s` duration check + anti-variant guard + `HTTP 206` seekable mirror probe).
2. **Official YouTube embedded playback** (visible IFrame player, Shorts/variant filter, label boost, `Referer`/`origin` compliance, auto-fallback on `100/101/150/153/2/5`).
3. **iTunes 30-second preview** (final fallback, explicitly labeled `30s Preview`).
4. **Unavailable** (when no appropriate authorized source exists).

---

## 2. Full 20-Track Benchmark Results

| # | Track | Group | iTunes Metadata | Audius Match | YouTube Top Match (`embedCheck`) | Actual Duration (iT / AU / YT) | Selected Fallback | Correct Recording? |
| - | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Blinding Lights** — The Weeknd | Intl | Yes *(returned Remix, 216s)* | No *(DJ Velocity Mix rejected)* | `TheWeekndVEVO` — Official Audio (`ok`) | 216s / — / **204s** | **YouTube** | **Yes** (YT beat iTunes Remix!) |
| 2 | **Starboy** — The Weeknd | Intl | Yes (`Starboy`, 230s) | No *(Dancehall Refix rejected)* | `The Weeknd - Topic` — Starboy (`ok`) | 230s / — / **231s** | **YouTube** | **Yes** |
| 3 | **Shape of You** — Ed Sheeran | Intl | Yes (`÷ (Deluxe)`, 234s) | No *(SING OFF cover rejected)* | `Ed Sheeran` — Official MV (`ok`) | 234s / — / **264s** *(MV intro/outro)* | **YouTube** | **Yes** |
| 4 | **Levitating** — Dua Lipa | Intl | Yes (`Future Nostalgia`, 204s) | No *(EDM RMX rejected)* | `Dua Lipa` — Official MV (`ok`) | 204s / — / **231s** *(MV)* | **YouTube** | **Yes** |
| 5 | **As It Was** — Harry Styles | Intl | Yes (`Harry's House`, 167s) | No *(Japanese Cover rejected)* | `HarryStylesVEVO` — Official Video (`ok`) | 167s / — / **166s** | **YouTube** | **Yes** |
| 6 | **Flowers** — Miley Cyrus | Intl | Yes (`Endless Summer Vacation`, 201s) | **Yes** (`Supermercado Amorim`, re-upload) | `MileyCyrusVEVO` — Official Video (`ok`) | 201s / **197s** / **202s** | **Audius** | **Yes** *(user re-upload)* |
| 7 | **Stay** — The Kid LAROI | Intl | Yes (`STAY`, 142s) | No *(mashup rejected)* | `The Kid LAROI - Topic` — STAY (`ok`) | 142s / — / **142s** | **YouTube** | **Yes** |
| 8 | **Believer** — Imagine Dragons | Intl | Yes (`Evolve`, 204s) | No *(92s clip rejected)* | `7clouds` — Lyrics (`ok`) | 204s / — / **205s** | **YouTube** | **Yes** *(lyric upload)* |
| 9 | **One More Time** — Daft Punk | Intl | Yes (`Discovery`, 320s) | No *(ST7V Edit rejected)* | `Daft Punk - Topic` — One More Time (`ok`) | 320s / — / **321s** | **YouTube** | **Yes** |
| 10 | **HUMBLE.** — Kendrick Lamar | Intl | Yes (`DAMN.`, 177s) | No *(185s, score 25 rejected)* | `Kendrick Lamar - Topic` — HUMBLE. (`ok`) | 177s / — / **177s** | **YouTube** | **Yes** |
| 11 | **Tum Hi Ho** — Arijit Singh | Indian | Yes (`Aashiqui 2`, 262s) | **Yes** (`Arshadjal`, re-upload) | `Arijit Singh - Topic` — Tum Hi Ho (`ok`) | 262s / **261s** / **263s** | **Audius** | **Yes** *(user re-upload)* |
| 12 | **Kesariya** — Arijit Singh | Indian | Yes *(returned Lofi Flip, 240s)* | No *(wrong song rejected)* | `7clouds` — Kesariya Lyrics (`ok`) | 240s / — / **266s** | **YouTube** | **Yes** *(YT beat iTunes Lofi!)* |
| 13 | **Chaleya** — Arijit Singh | Indian | Yes (`Chaleya (From "Jawan")`, 200s) | No | `T-Series` — Official Video (`ok`) | 200s / — / **188s** | **YouTube** | **Yes** |
| 14 | **Apna Bana Le** — Arijit Singh | Indian | Yes *(returned Vocals Only, 241s)* | No *(261s, score 20 rejected)* | `Lyrics By GS` — Apna Bana Le (`ok`) | 241s / — / **258s** | **YouTube** | **Yes** |
| 15 | **Chaiyya Chaiyya** — A.R. Rahman | Indian | Yes *(returned DJ Rajh Kapour cover)* | No | `Berklee College of Music` *(before fix)* (`ok`) | 267s / — / 210s | **YouTube** | **No** *(fixed: label boost + medley penalty)* |
| 16 | **Pasoori** — Ali Sethi | Indian | Yes (`Pasoori`, 224s) | No *(276s mismatch rejected)* | `zaini lyrics` — Coke Studio Lyrics (`ok`) | 224s / — / **225s** | **YouTube** | **Yes** |
| 17 | **Brown Munde** — AP Dhillon | Indian | Yes (`Brown Munde`, 254s) | **Yes** (`blackrock`, re-upload) | `Release - Topic` — Brown Munde (`ok`) | 254s / **254s** / **255s** | **Audius** | **Yes** *(user re-upload)* |
| 18 | **Excuses** — AP Dhillon | Indian | Yes (`Excuses`, 176s) | **Yes** (`Sahil`, re-upload) | `Intense` — Official Video (`ok`) | 176s / **176s** / **177s** | **Audius** | **Yes** *(user re-upload)* |
| 19 | **Lover** — Diljit Dosanjh | Indian | Yes (`MoonChild Era`, 190s) | No *(DJ Smitz Remix rejected)* | `Diljit Dosanjh` — Official MV (`ok`) | 190s / — / **188s** | **YouTube** | **Yes** |
| 20 | **Hood Talk** — Yung DSA | Indian | No *(returned `HOOD 06`)* | No | `YUNG DSA` — Official Lyric Video (`ok`) | 184s / — / **185s** | **YouTube** | **Yes** |

---

## 3. Real Failure Points Identified & Fixed

1. **YouTube `Error 153` (`EMBEDDER_IDENTITY_MISSING_REFERRER`):**
   - Without a `Referer` header, YouTube rejected even `embeddable: true` official videos (including `YUNG DSA - HOOD TALK`, `D72IGt5CYl4`), causing auto-fallback to skip past the real song to a fan channel.
   - **Fix:** Added `<meta name="referrer" content="strict-origin-when-cross-origin" />` in `index.html`, plus `host`, `origin`, `widget_referrer`, and `referrerpolicy="strict-origin-when-cross-origin"` on the iframe in `src/components/YouTubeFallbackModal.jsx`.
2. **YouTube Shorts & Spam Noise:**
   - Queries like `Hood Talk Yung DSA` returned up to **7 Shorts / fan clips** in the top 15 results.
   - **Fix:** Hard-filtered `< 65s`, `#shorts`, `ytshorts`, `status`, `ringtone`, `reaction`, `karaoke`, `tutorial`, and `20m+` mixes in `src/services/youtubeApi.js`.
3. **Variant Poisoning from iTunes Metadata (`Blinding Lights Remix`, `Kesariya Lofi Flip`, `Apna Bana Le Vocals Only`):**
   - Feeding a variant iTunes track's duration into YouTube matching skewed scores toward the wrong duration.
   - **Fix:** `scoreCandidate` now ignores `durationMsHint` when the hint title itself contains variant keywords (`remix`, `lofi`, `vocals only`, `flip`, `slowed`, `acoustic`, `live`).
4. **Live/College Performance Beating Studio Upload (`Chaiyya Chaiyya`):**
   - `A. R. Rahman Meets Berklee - Chaiyya Chaiyya (3 of 16)` (210s) outscored studio uploads because Indian record labels weren't boosted and `meets berklee` / `> 45s` duration mismatch weren't penalized.
   - **Fix:** Added authoritative label boosts (`T-Series`, `Sony Music India`, `YRF`, `Zee Music Company`, `Tips Official`, `Saregama Music`, `Coke Studio`, etc.), `-22` penalty for `meets berklee` / `medley` / `session` / `unplugged`, and `-20` for duration mismatch `> 45s` (cache bumped to `vs_yt_candidates_v4`).
5. **Dual Audio / Broken Queue Transitions Across Providers:**
   - **Fix:** `playFullWithPriority()` in `src/context/PlayerContext.jsx` swaps matched Audius tracks **in-place** inside the existing queue (preserving `Next`/`Prev`), pauses `<audio>` before opening YouTube, closes YouTube automatically whenever `<audio>` fires `play`, and advances to the next queue track when YouTube fires `ENDED`.

---

## 4. Honest Remaining Limitations
- **Audius matches on mainstream hits are user re-uploads**, not verified label accounts — strict identity/duration checks reduce bad picks, but official rights can vary.
- **No free legal API delivers every copyrighted mainstream track as raw background MP3 audio.** Official YouTube embeds remain the broadest anonymous full-length option, subject to individual rights-holder embed restrictions (`101/150`) and iOS Safari background pause behavior.
- **Production deployment (Netlify):** Add `VITE_YOUTUBE_API_KEY` to your GitHub Actions / Netlify build environment secrets (do not commit `.env`).
- **YouTube daily quota:** Free tier allows `10,000` units/day (`search.list` = 100 units, batched `videos.list` = 1 unit). Session caching (`6h` TTL) prevents repeat searches from consuming quota.
