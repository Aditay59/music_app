# Multi-Source YouTube Video ID Discovery Engine — Benchmark & Regression Report

> **Date:** `2027-01-01T07:39:34Z`  
> **Script:** `node scripts/discovery-engine-benchmark.mjs`  
> **Build:** `npm run build` passed (`1.84s`, `168` modules transformed, `dist/assets/index-53603648.js` `451.01 kB`).

---

## 1. Architecture Implemented
- **Permanent IndexedDB Canonical Store** (`src/services/discovery/canonicalVideoStore.js`):
  - Database `vs_canonical_video_db` → object store `mappings` (keyPath: `trackKey = normalizedTitle|normalizedArtist`).
  - Stores `{ trackKey, videoId, title, artist, channel, duration, provider, verificationStatus, lastVerified, region, availabilityStatus }`.
  - **No 30-day expiration on valid mappings.** Entries are only marked `blocked` / revalidated when the official YouTube IFrame Player emits a permanent failure (`Error 100 / 101 / 150`; raw IPv4 `Error 153` does NOT invalidate).
  - One-time automatic migration from `vs_yt_candidates_v6` & `vs_yt_album_map_v1`.
- **In-Flight Request Deduplication & Multi-Provider Router** (`src/services/discovery/discoveryRouter.js`):
  - Order: **Permanent IndexedDB** → **In-flight Promise Dedupe** → **YouTube Data API v3** → **SerpApi** (`/api/yt-search-backup`, `250` free/mo) → **DataForSEO** (optional server route).
  - Every winning match persists permanently into IndexedDB.
- **Excluded Unofficial Adapters (Documented Rationale):**
  - `ytmusicapi`, `youtubei.js`, Python `innertube`, `brohoya/ytm-api`: undocumented InnerTube (`youtubei`) endpoints violate YouTube Terms, trigger cloud IP bot blocks, and break silently on payload shifts.
  - `Invidious`, `Piped`: unstable volunteer public proxies with frequent `429`/bot blocks and no SLA.
- **Playback Boundary Preserved:** All YouTube playback remains strictly inside the official visible YouTube IFrame Player (`YouTubeFallbackModal.jsx`). Zero audio extraction, zero hidden players, zero ad/DRM circumvention.

---

## 2. Live Measured Benchmark Results (2027-01-01)

| Test / Provider | Status | Success / Hits | Avg Latency | Request Consumption | Notes |
|---|---|---|---|---|---|
| **Canonical Store Unit Test** (`brownie\|cheema y`) | **PASS** | `saved=true`, `invalidated=true` | `<1ms` | **`0` API calls** | Only invalidates on permanent `100/101/150` |
| **Apple iTunes Search API** (20 tracks) | `HTTP 200` | **`20 / 20`** | **`42ms`** *(warm edge)* | `$0`, unlimited | Primary metadata & honest preview fallback |
| **Audius Public API** (20 tracks) | `HTTP 200` | `17 / 20` | `767ms` | `$0`, unlimited | Strict matching protects against remixes/covers |
| **YouTube `playlistItems.list`** (*Area 51*, `PLRd2up1W4qWQ`) | **`HTTP 200`** | **`10 / 10` embeddable** | `416ms` | **`1` gen. unit (`0` `search_list`)** | Full-length playback works even during `429` |
| **YouTube `search.list`** | `HTTP 429` | `RESOURCE_EXHAUSTED` | `116ms` | `100/day` cap reached | Resets daily (~1:30 PM IST) |
| **Local SerpApi Route** (`/api/yt-search-backup`) | **`HTTP 200`** | `configured: false` | `11ms` | Ready for key | Drop `SERPAPI_API_KEY` in `.env` + Netlify |

---

## 3. Verification Checklist
- [x] Existing Audius native playback & HTTP 206 seeking preserved
- [x] Existing iTunes metadata & honest preview fallback preserved
- [x] Existing 5-band Web Audio EQ preserved
- [x] Existing playlists, albums, Home shelves, Search list rows & mobile swipe deck preserved
- [x] Official visible YouTube IFrame Player preserved (`YouTubeFallbackModal.jsx`)
- [x] Zero private credentials exposed in `VITE_*` frontend code
- [x] Clean production build (`npm run build`, `1.84s`)
