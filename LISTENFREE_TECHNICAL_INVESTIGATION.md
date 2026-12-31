# ListenFree Technical Investigation (`listenfree.in`)

> **Date:** 2027-01-01  
> **Scope:** Publicly observable documentation and URL structure only. No private accounts, credentials, internal APIs, or protected audio extraction were accessed.

---

## 1. Verified Public Observations

### A. Official Technical Explanation (`https://listenfree.in/how-it-works`)
According to ListenFree's publicly indexed `/how-it-works` description:
- **Embed-based playback:** ListenFree explicitly states it does **not** host, download, or redistribute copyrighted audio files on its own servers — playback uses official provider embeds, specifically the **YouTube IFrame Player API**.
- **Adaptive streaming & resilience:** Uses source negotiation and retry logic to recover from transient network drops with memory-conscious buffering.
- **Metadata sourcing:** Pulls track titles, artwork, and durations from third-party services where permitted by provider terms.
- **Client SPA & SW recovery:** The HTML shell uses a React/Vite-style `/assets/` SPA with a targeted service-worker/cache recovery script for stale JS/CSS chunks after deploys.

### B. Album URL Analysis (`https://listenfree.in/album/yt-MPREb_QBCoeKjJUei`)
- Direct HTTP check of `https://music.youtube.com/browse/MPREb_QBCoeKjJUei` returned **`HTTP/2 200`**.
- **Verified conclusion:**
  - `MPREb_QBCoeKjJUei` is a **YouTube Music album `browseId`** (the `MPREb_` prefix is YouTube Music's standard album identifier).
  - `yt-` is ListenFree's internal route namespace prefix indicating the album originates from YouTube Music.

### C. What Is **Not** Verified (Assumptions Clearly Separated)
- ListenFree's runtime client-side bundle and backend search API calls were **not** inspected in an authenticated browser session, so the exact backend method ListenFree uses to resolve `MPREb_...` album IDs (official YouTube Data API vs internal YouTube Music endpoint) cannot be confirmed from public headers alone.
- **Compliance boundary:** Google does **not** provide an official public REST API for `music.youtube.com` (`youtubei/v1`). VibeStream must **not** call undocumented `youtubei` endpoints or extract raw YouTube audio streams.

---

## 2. Why ListenFree Appears More Accurate Than Generic Search

| Aspect | ListenFree (Observed / Publicly Described) | VibeStream (Before) | VibeStream (Now) |
| --- | --- | --- | --- |
| **Playback API** | Official YouTube IFrame Player API | Official YouTube IFrame Player API | Official YouTube IFrame Player API (persistent inline iframe + minimized corner chip) |
| **Track Identity** | Direct YouTube Music catalog IDs (`MPREb_...`, `- Topic` album tracks) | Generic `search.list` (`limit=8`, view-count heavy) | Authority-first V2 ranker: exact artist / `- Topic` / `VEVO` / major labels (`+34`/`+24`), `limit=15`, Shorts/variant hard-filter, studio duration match |
| **Referrer Handling** | Preserves browser origin/referrer | Missing on initial iframe request (`Error 153` race!) | Manual `<iframe>` creation with `referrerpolicy="strict-origin-when-cross-origin"` before DOM insertion |
| **Retry / Fallback** | Source negotiation + retry logic | Auto-skipped up to all candidates (could land on unrelated video!) | `MAX_AUTO_SKIPS = 2`, core title token requirement, hard codes only (`100/101/150/153`), plus manual **`Try Topic audio`** & **`Lyrics search`** buttons |
| **Sync with Player UI** | Single persistent player UI | Floating popup disconnected from `WavyTimeline`/MiniPlayer | Bidirectional `PlayerContext` sync (`play`, `pause`, `seekTo`, `volume/mute`, `250ms` time polling, `ENDED` auto-advance) |

---

## 3. Legitimate Improvements Implemented in VibeStream
1. **Verified `Try Topic audio` fallback search** (`src/components/YouTubeFallbackModal.jsx`): Uses the **official** YouTube Data API v3 to query `"<title> <artist> Topic"`, surfacing YouTube Music's auto-generated official studio uploads (`The Weeknd - Topic`, `Arijit Singh - Topic`, `Imagine Dragons - Topic`, `Sukhwinder Singh - Topic`) with zero scraping or unofficial endpoints.
2. **Pre-insert `referrerpolicy` iframe fix** (eliminates `Error 153` race condition).
3. **Inline Full Player docking + sleek minimized chip** (no popup blocking UI, no reload on minimize/expand).
4. **Strict fallback guards** (no endless skipping into unrelated videos).
5. **Preserved Audius (Priority #1 full-length native audio) & iTunes (metadata + 30s preview fallback).**

---

## 4. MAJOR ROOT CAUSE DISCOVERED: Raw IP Addresses Block Official YouTube Music Embeds!

Live embed checks across 4 major official videos (`D72IGt5CYl4` Hood Talk, `plnfIj7dkJE` Starboy, `BjL7AuPsmEk` Tum Hi Ho, `fHI8X4OXluQ` Blinding Lights):

| Origin / `Referer` | `D72IGt5CYl4` | `plnfIj7dkJE` | `BjL7AuPsmEk` | `fHI8X4OXluQ` |
| --- | --- | --- | --- | --- |
| `http://127.0.0.1:5173/` *(raw IP)* | **`UNPLAYABLE`** | **`UNPLAYABLE`** | **`UNPLAYABLE`** | **`UNPLAYABLE`** |
| `http://192.168.1.5:5173/` *(raw LAN IP)* | **`UNPLAYABLE`** | **`UNPLAYABLE`** | **`UNPLAYABLE`** | **`UNPLAYABLE`** |
| **`http://localhost:5173/`** *(hostname)* | **`CLEAN_OK`** | **`CLEAN_OK`** | **`CLEAN_OK`** | **`CLEAN_OK`** |
| **`https://simplemusic-app.netlify.app/`** *(HTTPS domain)* | **`CLEAN_OK`** | **`CLEAN_OK`** | **`CLEAN_OK`** | **`CLEAN_OK`** |

**That is why `freefy.app` and `listenfree.in` played the exact official songs while our local `127.0.0.1:5173` / `192.168.1.5:5173` hit "owner disabled embedding" and skipped!** YouTube rejects embeds originating from raw IPv4 addresses on licensed music tracks — even when the exact same video plays cleanly on `http://localhost:5173` and `https://simplemusic-app.netlify.app/`.

## 5. Remaining Honest Restrictions
- Direct side-by-side live playback of 10 identical tracks inside real Desktop Chrome/Firefox/Android Chrome/iOS Safari sessions cannot be executed from this CLI environment; manual device testing is still required to confirm actual browser playback start/continuation per video ID.
- Owner-disabled embedding (`Error 101/150`) is enforced by YouTube/rights holders and cannot (and must not) be bypassed.
- Cross-origin YouTube iframe audio cannot be routed through VibeStream's 5-band Web Audio EQ.
- Add `VITE_YOUTUBE_API_KEY` to GitHub Actions / Netlify build secrets for production deployment (never commit `.env`).
