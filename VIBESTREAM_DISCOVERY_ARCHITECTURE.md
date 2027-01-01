# Recommended VibeStream Discovery Architecture

> **Date:** 2027-01-01  
> **Status:** Blueprint recommendation based on live benchmarks & policy review. **Zero new providers integrated yet.**

---

## 1. Final Recommendations by Category

| Category | Winner | Why |
|---|---|---|
| **Best Free Metadata & Discovery Source** | **Apple iTunes Search API** | `20/20 HTTP 200`, `319ms` avg, `ACAO: *`, unlimited free, exact studio durations & 600×600 art across international + Indian hits |
| **Best Compliant Video ID Discovery** | **YouTube Data API v3** *(paired with 30d cache + 1-call album resolver + `playlistItems.list`)* | Only official source for YouTube `videoId`s; compliant, reliable, `$0` cost |
| **Best Playlist Discovery Source** | **YouTube `playlistItems.list`** | **1 general unit per 50 tracks (`0` `search_list` quota)**; verified `HTTP 200` even while `search.list` was `429` |
| **Best YouTube Music Catalogue Source (Official)** | **`OLAK5uy_` playlists via `search.list?type=playlist` → `playlistItems.list`** | Avoids ToS-violating `MPREb_` InnerTube scraping while unlocking full album tracklists in 1 call |
| **Best Commercial Search Fallback** *(only if ever needed)* | **SerpApi** (250 free/mo to start) or **DataForSEO** ($0.60–$2.00/1k pay-as-you-go) | Backend proxy only; clean structured JSON without scraping risk on your own servers |
| **Best Overall Combination** | **iTunes (metadata) + Audius (strict native full audio) + Shared Persistent Video-ID DB + Official YouTube Data API v3 (`playlistItems.list` & 1-call album resolver) + Official IFrame Player** | Maximum accuracy, zero ToS risk, tiny quota footprint, `$0/mo` cost |

### Sources to Avoid
- **Invidious & Piped public instances (`Class E`)** — shrinking network, frequent YouTube `429`/bot blocks, no SLA, poor reliability.
- **Deezer Public API (for India / frontend)** — returned **`0/20` tracks** (`{"data":[],"total":117}`) + **`ACAO: null`** (blocks browsers).
- **MusicBrainz (for live YouTube ID discovery)** — **`40%` `503` rate** at `1.1s` spacing, **`0/3` YouTube URLs**, blocks browser `User-Agent`.
- **RapidAPI unofficial scrapers (`Class B/D`)** — ToS risk and sudden breakage when YouTube updates defenses.
- **Unofficial InnerTube clients (`ytmusicapi`, `youtubei.js`, `yt-dlp`, `brohoya/ytm-api`, `AdrienMttn/ytmusic`)** — violate YouTube Terms, risk datacenter IP blocks / account flags, break silently on payload changes.

### Sources Requiring Further Policy Review Before Any Use
- **Commercial SERP APIs** (SerpApi, DataForSEO, Brave Search Video) — permissible for discovery metadata via a backend proxy; confirm terms prohibit caching beyond allowed windows or bypassing YouTube API requirements.
- **Spotify Web API** — sandbox capped at 5 users; full playback requires paid Premium per listener.

---

## 2. Proposed Centralized Discovery Architecture (Quota-Minimizing)

```mermaid
flowchart TD
  U["User Search / Tap Song / Open Album"] --> M["Metadata Layer: iTunes (primary) + Local Library + Audius"]
  M --> A{"Strict Audius Full-Audio Match?"}
  A -->|Yes| P1["Native HTML5 Audio (HTTP 206 + 5-band EQ)"]
  A -->|No| C1{"Local 30d Cache Hit? (vs_yt_candidates_v6 / vs_yt_album_map_v1)"}
  C1 -->|Yes: 0 quota| YT["Official YouTube IFrame Player (visible embed)"]
  C1 -->|No| C2{"Shared Music ID DB? (Optional: Supabase / Firebase free tier)"}
  C2 -->|Yes: 0 quota| YT
  C2 -->|No| Q{"Album or Playlist?"}
  Q -->|Playlist ID| PL["playlistItems.list (1 general unit / 50 songs, 0 search_list)"]
  Q -->|Album| AL["1x search.list?type=playlist -> playlistItems.list (saves 10x-20x quota!)"]
  Q -->|Single Song| S1["1x search.list?type=video + 1x videos.list batched"]
  PL --> SAVE["Save to Local 30d Cache + Shared DB"]
  AL --> SAVE
  S1 --> SAVE
  SAVE --> YT
  S1 -->|429 / Quota Exhausted| FB["Honest iTunes 30s Preview Fallback"]
```

---

## 3. Recommended Next Steps (In Priority Order)
1. **Keep zero-quota Home + 30-day `localStorage` cache + 1-call album resolver** *(already implemented in VibeStream!)*.
2. **Pre-seed Home's curated shelves from public YouTube Music playlist IDs** (`playlistItems.list`, `0` `search_list` quota) so full-length trending tracks play even during a `search.list` `429`.
3. **Add a tiny shared `trackKey → { videoId, title, channelTitle, durationSec }` cache** (e.g., Supabase free tier, 1 table) so you + your 2–3 friends share every matched song forever (`0` duplicate lookups!).
4. **Submit a free YouTube Data API v3 quota increase request** in Google Cloud Console (`project_number: 39156635931`) for `Search Queries per day`.
5. *(Optional future only if quota increase is denied)* Add a thin serverless proxy backed by **SerpApi** (250 free/mo) or **DataForSEO** ($0.60–$2/1k) as a backup video-ID lookup **before** falling back to 30s preview.

---

## 4. Non-Negotiable Compliance Rules
- Actual YouTube playback **must** remain through the **official visible YouTube IFrame Player API**.
- Never extract raw audio streams, bypass ads/DRM, or circumvent `Error 101/150`.
- Keep all API keys restricted (`VITE_YOUTUBE_API_KEY` HTTP-referrer restricted; commercial API keys strictly server-side).
