# Final Recommendation — Single-User VibeStream

> **Date:** 2027-01-01  
> **Goal:** Reliable song, video, album, and playlist discovery for **1 primary user** with **`$0` (or near-`$0`) recurring cost**, **minimal YouTube quota burn**, **accurate Indian + international matching**, and **low maintenance**.

---

## 🏆 Recommended Architecture: **Pure Frontend-Only Official Stack** *(+$0 Optional Upgrade)*

Keep VibeStream **frontend-only on React + Vite** with this exact pipeline — **no local daemon, no unofficial scrapers, no public proxy failures**:

1. **Primary Discovery & Metadata:** **Apple iTunes Search API** (`20/20`, `319ms`, `$0`, unlimited, exact durations & 600×600 art).
2. **Native Full-Audio Priority #1:** **Audius API** (strict match only; `HTTP 206` seek + 5-band Web Audio EQ).
3. **Zero-Quota Full Playlists & Home:** **YouTube `playlistItems.list`** (`1` general unit per `50` songs, **`0` `search_list` quota** — verified `HTTP 200` even during `429`!).
4. **10×–20× Cheaper Albums:** **1-call Album Resolver** (`1× search.list?type=playlist` → `playlistItems.list` → cross-seed `vs_yt_candidates_v6`).
5. **30-Day Local Persistence:** **`localStorage` caches** (`vs_yt_candidates_v6`, `vs_yt_album_map_v1`, `vs_home_yt_v3`, `vs_yt_playlist_cache_v1`) so replays cost **`0` quota**.
6. **Playback:** **Official visible YouTube IFrame Player API** (`http://localhost:5173/` locally, HTTPS on Netlify) — **unlimited free playback**.
7. **Honest Fallback:** **iTunes 30-second preview** only when neither Audius nor YouTube resolves.

*(Steps 1–7 are **already built** into VibeStream!)*

---

## Optional Next Upgrades (Only If You Ever Hit `100/day` Again)

| Priority | Upgrade | Effort | Monthly Cost | Benefit |
|---|---|---|---|---|
| **1 (Best Free Fix)** | Request a YouTube Data API v3 `Search Queries per day` increase in Google Cloud Console (`project_number: 39156635931`) | 5 min form | **`$0`** | Permanently lifts the `100/day` cap |
| **2 (Zero-Quota Home)** | Seed Home shelves from curated public YouTube Music playlist IDs via `playlistItems.list` | 15 min | **`$0`** | Full-length trending playback even during a `429` |
| **3 (Cross-Device Sync)** | Add a tiny **Supabase free-tier** table (`trackKey → videoId`) via Netlify Function | ~30 min | **`$0`** | Laptop + iPhone share every matched song forever |
| **4 (Paid/Backup Overflow)** | Netlify Function calling **SerpApi** (250 free/mo, no CC) when `search.list` returns `429` | ~20 min | **`$0`** *(up to 250/mo)* | Instant backup without running a local server |

---

## What to Explicitly Skip
- **`ytmusicapi`, `youtubei.js`, Python `innertube`, `brohoya/ytm-api`** — unnecessary maintenance, ToS risk, and require running a backend/local service for a problem that official `playlistItems.list` + 30d caching + 1-call album lookup already solves cleanly.
- **Invidious / Piped public instances** — too unreliable (`429`/bot blocks, shrinking public network).
- **DataForSEO** — great pay-as-you-go pricing (`$0.60–$2/1k`), but `$50` upfront deposit is overkill for 1 user.
- **Deezer Public API** — geo-filtered (`0/20` tracks returned in India) + no browser CORS.
- **MusicBrainz** — `40%` `503` rate + `0/3` YouTube URLs.

---

## Bottom Line
For a **single-user personal VibeStream install**, **staying on the official zero-backend stack + submitting one Google Cloud quota increase form (plus optional SerpApi 250/mo overflow via Netlify Function)** gives you the **highest accuracy, `$0/mo` cost, best iPhone compatibility, and virtually zero maintenance.**
