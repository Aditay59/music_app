# VibeStream — Final Discovery Engine Stress Test Report

> **Date:** `2027-01-01`  
> **Scope:** Tests 1–6 executed without modifying playback/UI or committing/pushing.  
> **Real `search.list` Quota Consumed by This Stress Test:** **`0` calls** (`1` batched `videos.list` call used only 1 general quota unit).  
> **Honesty Rule:** Every untested upstream credentialed API and unverified device-browser playback check is explicitly marked **`NOT LIVE TESTED`**.

---

## Executive Summary

| Test | Status | Key Measured Result |
|---|---|---|
| **TEST 1 — Simulated HTTP `429` Quota Exhaustion** | **PASS** *(logic verified)* | Cache-first `0` calls · concurrent dedupe `1` call for `2` requests · SerpApi fallback on `429` · DataForSEO fallback when SerpApi fails · graceful no-crash on total failure · saved ID reused at `0` calls |
| **TEST 2 — Backup Providers (SerpApi / DataForSEO / Last.fm)** | **SerpApi: `5/5` LIVE PASS!** | `SERPAPI_API_KEY`: **ACTIVE** (`5/5` brand-new uncached songs resolved + `embed=OK`, `0` YT `search.list` calls, avg `2,267ms`) · `DATAFORSEO`: **missing (`NOT LIVE TESTED`)** · `VITE_LASTFM_API_KEY`: **missing (`NOT LIVE TESTED`)** |
| **TEST 3 — 20-Song Official Metadata & Embeddability** | **`20 / 20` PASS** | `videos.list HTTP 200` · `20/20` `embeddable=true` · `0/20` blocked in `IN` · `0` `search.list` calls |
| **TEST 4 — Full-Length Embed Playability (`localhost:5173`)** | **`20 / 20` HTML OK** *(live browser playback noted separately)* | Avg embed HTML latency **`283ms`** · `0` `UNPLAYABLE` / `100` / `101` / `150` flags on `http://localhost:5173/` |
| **TEST 5 — Persistence (`canonicalVideoStore.js`)** | **Unit PASS** *(IndexedDB cross-reload: manual browser check needed)* | Real store saved `blinding lights|the weeknd` → retrieved `fHI8X4OXluQ` → invalidated cleanly on simulated `Error 150` (`clearedAfter150: true`) |
| **TEST 6 — Commit/Push Hold** | **Held as requested** | Zero git commit or push performed |

---

## TEST 1 — Simulated `HTTP 429` Quota Exhaustion & Deduplication
Executed without consuming real YouTube quota (`callLog` assertions verified step-by-step):
- **Cache-first hit (`starboy|the weeknd`):** Returned `source: 'canonical-cache'` with **`0` external calls**.
- **Concurrent duplicate calls (2× `blinding lights|the weeknd` simultaneously):** Deduplicated to **`1` YT call + `1` SerpApi fallback call**; both callers received the same video ID.
- **SerpApi failure → DataForSEO fallback (`flowers|miley cyrus`):** Fell through cleanly to `dataforseo`.
- **All providers fail (`unknown song|nobody`):** Returned `{ source: 'none', quotaLimited: true }` with **no exception / crash**.
- **Subsequent replay (`blinding lights|the weeknd`):** Reused saved ID from cache with **`0` additional calls**.
- **Permanent error invalidation (real `canonicalVideoStore.js` module):**
  - `buildCanonicalTrackKey('Blinding Lights (Official Video)', 'The Weeknd')` → `'blinding lights|the weeknd'`
  - Saved `fHI8X4OXluQ` → retrieved `fHI8X4OXluQ` → `markCanonicalVideoFailed(..., 'yt-error-150')` → subsequent `getCanonicalVideo()` returned `null` (allows clean revalidation).

---

## TEST 2 — Backup Provider Credential & Upstream Status

| Provider | Credentials Present (`.env`) | Upstream Live Test | Free Tier / Pricing |
|---|---|---|---|
| **SerpApi** (`/api/yt-search-backup`) | **`true`** (`SERPAPI_API_KEY` configured) | **`5 / 5` LIVE PASS** *(+ album `playlists[]`: `8` hits incl. `OLAK5uy_`)* | `250` free searches/mo (no CC), then `$25/mo` (1k = `$25.00/1k`) |
| **DataForSEO** (`/api/dataforseo-search`) | **`false`** (`DATAFORSEO_LOGIN/PASSWORD` missing) | **`NOT LIVE TESTED`** | `$50` min deposit, `$0.60–$2.00/1k` (no expiry) |
| **Last.fm** (`lastFmProvider.js`) | **`false`** (`VITE_LASTFM_API_KEY` missing) | **`NOT LIVE TESTED`** *(CORS `*` verified)* | Free (`5 req/sec`; metadata only, no video IDs) |

### SerpApi Live Upstream Test — 5 Brand-New Uncached Songs (`0` YouTube `search.list` Calls)
*Executed via local Vite server route `/api/yt-search-backup` (`gl=in`, `hl=en`). Average upstream latency: **`2,267ms`**. All 5 returned valid video IDs verified embeddable on `http://localhost:5173/` (`UNPLAYABLE` flags: `0/5`).*

| # | Track | Category | Video ID | Channel | Duration | Latency | Playlists Returned | `localhost:5173` Embed |
|---|---|---|---|---|---|---|---|---|
| 1 | Die With A Smile | Intl | `kPa7bsKwL-c` | `Lady Gaga` | `4:13` | `2,430ms` | `1` | **OK** |
| 2 | Tauba Tauba | Bollywood | `LK7-_dgAVQE` | `Saregama Music` | `3:42` | `1,960ms` | `1` | **OK** |
| 3 | Hass Hass | Punjabi | `jADTdg-o8i0` | `Diljit Dosanjh` | `2:33` | `2,714ms` | `2` | **OK** |
| 4 | Nanchaku | DHH | `VjJtH7xM8G4` | `Seedhe Maut` | `3:19` | `1,791ms` | `1` | **OK** |
| 5 | Hood Talk | DHH / Recent | `D72IGt5CYl4` | `YUNG DSA` | `3:05` | `2,438ms` | `1` | **OK** |

### SerpApi Album Playlist Fallback Test (`Area 51 Cheema Y album`)
- **Endpoint:** `GET /api/yt-search-backup?q=Area+51+Cheema+Y+album` (`0` extra credits, `0` YouTube `search.list` calls)
- **Result:** `configured: true`, `candidatesCount: 0` (expected for explicit album query), **`playlistsCount: 8`**
- **Top official album release returned:** `OLAK5uy_l9J-AuGofho7SPHJUH6l0drhJgJ2N1ADo` (*Area 51* — `Cheema Y, Gur Sidhu`) — automatically prioritized (`+45` score bonus) by `resolveYouTubeAlbumPlaylistMap()`, plus `PLcaH-s8W8zAU` (*AREA 51 OFFICIAL ALBUM | CHEEMA Y | GUR SIDHU* — `Brown Town Music`).

*(DataForSEO and Last.fm local route `{ status: 200, configured: false }` responses are intentionally **NOT** counted as successful upstream searches.)*

---

## TEST 3 & TEST 4 — 20-Song Official Benchmark & Embed Playability (`localhost:5173`)
*`videos.list` HTTP `200` (1 general quota unit, `0` `search.list` calls). Avg embed HTML latency: **`283ms`**. Note: YouTube embed HTML checks confirm zero `UNPLAYABLE`/error flags for `http://localhost:5173/` Referer; actual cross-browser audio/video painting must still be confirmed on real Chrome/Firefox/Android/iOS devices.*

| # | Track | Category | Video ID | Channel | Duration | API `embeddable` | `IN` Blocked | `localhost:5173` Embed | Latency |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Blinding Lights | Intl Original | `fHI8X4OXluQ` | `TheWeekndVEVO` | `PT3M24S` | `true` | `false` | **OK** | `512ms` |
| 2 | Starboy | Intl Topic | `plnfIj7dkJE` | `The Weeknd - Topic` | `PT3M51S` | `true` | `false` | **OK** | `300ms` |
| 3 | Shape of You | Intl Original | `JGwWNGJdvx8` | `Ed Sheeran` | `PT4M24S` | `true` | `false` | **OK** | `232ms` |
| 4 | Levitating | Intl Original | `TUVcZfQe-Kw` | `Dua Lipa` | `PT3M51S` | `true` | `false` | **OK** | `244ms` |
| 5 | As It Was | Intl VEVO | `H5v3kku4y6Q` | `HarryStylesVEVO` | `PT2M46S` | `true` | `false` | **OK** | `312ms` |
| 6 | Flowers | Intl VEVO | `G7KNmW9a75Y` | `MileyCyrusVEVO` | `PT3M22S` | `true` | `false` | **OK** | `248ms` |
| 7 | Stay | Intl Topic | `rkYlZnIbe2E` | `The Kid LAROI - Topic` | `PT2M22S` | `true` | `false` | **OK** | `356ms` |
| 8 | Believer | Intl Topic | `3uSfERhxvlg` | `Imagine Dragons - Topic` | `PT3M25S` | `true` | `false` | **OK** | `245ms` |
| 9 | One More Time | Intl Original | `A2VpR8HahKc` | `Daft Punk` | `PT5M21S` | `true` | `false` | **OK** | `246ms` |
| 10 | HUMBLE. | Intl Topic | `ov4WobPqoSA` | `Kendrick Lamar - Topic` | `PT2M57S` | `true` | `false` | **OK** | `284ms` |
| 11 | Tum Hi Ho | Bollywood Topic | `BjL7AuPsmEk` | `Arijit Singh - Topic` | `PT4M23S` | `true` | `false` | **OK** | `262ms` |
| 12 | Kesariya | Bollywood Label | `6mr4cYJ7yew` | `Sony Music India` | `PT4M22S` | `true` | `false` | **OK** | `233ms` |
| 13 | Chaleya | Bollywood Label | `VAdGW7QDJiU` | `T-Series` | `PT3M8S` | `true` | `false` | **OK** | `312ms` |
| 14 | Apna Bana Le | Bollywood Label | `u2NAuswnTKs` | `Zee Music Company` | `PT4M33S` | `true` | `false` | **OK** | `270ms` |
| 15 | Chaiyya Chaiyya | Bollywood Topic | `9MX-QejdVaQ` | `Sukhwinder Singh - Topic` | `PT6M47S` | `true` | `false` | **OK** | `262ms` |
| 16 | Pasoori | Coke Studio/Cover | `Gq5USxLsSBk` | `Ali Sethi` | `PT3M26S` | `true` | `false` | **OK** | `250ms` |
| 17 | Brown Munde | Punjabi Topic | `YBTVJ_jWIGk` | `Release - Topic` | `PT4M15S` | `true` | `false` | **OK** | `256ms` |
| 18 | Excuses | Punjabi | `vX2cDW8LUWk` | `Intense` | `PT2M57S` | `true` | `false` | **OK** | `305ms` |
| 19 | Lover | Punjabi Official | `3K66ntQkJko` | `Diljit Dosanjh` | `PT3M10S` | `true` | `false` | **OK** | `267ms` |
| 20 | Brownie | DHH / Recent | `RA6R22nedK0` | `Brown Town Music` | `PT2M43S` | `true` | `false` | **OK** | `268ms` |

---

## Remaining Limitations & Credentials Needed
1. **Production SerpApi key:** `SERPAPI_API_KEY` is live in local `.env`; add it to **Netlify → Site Settings → Environment Variables** for production fallback (and keep `VITE_YOUTUBE_API_KEY` in GitHub Actions secrets if deploying via Actions).
2. **DataForSEO & Last.fm live upstream calls:** Still `NOT LIVE TESTED` — require `DATAFORSEO_LOGIN` + `DATAFORSEO_PASSWORD` (`$50` min deposit) and/or `VITE_LASTFM_API_KEY` (free, metadata only).
3. **Real-browser IndexedDB close/reopen verification:** Unit test passed on `canonicalVideoStore.js`'s in-memory path; confirm `vs_canonical_video_db` entries persist in Chrome DevTools → **Application → IndexedDB** after closing and reopening `http://localhost:5173/`.
4. **iOS background YouTube iframe playback:** OS-enforced restriction (iOS Safari/PWA suspends cross-origin YouTube embeds when minimized/locked); native `<audio>` tracks (Audius, Local MP3s, iTunes previews) keep playing via Media Session API.
5. **Raw IPv4 embeds (`127.0.0.1` / `192.168.x.x`):** Always use **`http://localhost:5173/`** locally or **`https://simplemusic-app.netlify.app/`** in production.
