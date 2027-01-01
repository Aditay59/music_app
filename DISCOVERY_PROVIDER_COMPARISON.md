# Discovery Provider Comparison — Single-User VibeStream

> **Date:** 2027-01-01  
> **Scope:** Single primary user, React + Vite, currently frontend-only (no hosted backend). Existing `iTunes`, `Audius`, and official `YouTube IFrame Player` remain intact.  
> **Evidence Policy:** Clearly separates **live-verified results** from **documented/theoretical capabilities**. Zero undocumented endpoints were integrated or tested live.

---

## 1. Existing Official Baseline (Already Integrated)

| Provider | Song | Artist | Album | Playlist | Video IDs | CORS | Cost | Runtime |
|---|---|---|---|---|---|---|---|---|
| **Apple iTunes Search API** | Verified (`20/20`) | Yes | Verified | No | No | `*` (UA proxy on iOS) | `$0` | Frontend |
| **Audius Public API** | Verified (`17/20` hits, mostly remixes) | Partial | No | Yes | No (native MP3) | `*` (`api.audius.co`) | `$0` | Frontend |
| **YouTube Data API v3 (`search.list`)** | Verified (`429` today) | Yes | Via `type=playlist` | Yes | **Yes** | Yes (restricted key) | `$0` (`100` search/day) | Frontend |
| **YouTube Data API v3 (`playlistItems.list`)** | Via playlist | Via snippet | Via `OLAK5uy_` | **Verified (`200`)** | **Yes** | Yes (restricted key) | `$0` (`1` gen. unit / 50 songs) | Frontend |

---

## 2. YouTube Music Catalogue Libraries *(Documented — NOT live-tested)*

All four libraries rely on YouTube's undocumented internal **InnerTube (`youtubei/v1/*`)** protocol. They require **Node.js / Python** (cannot run directly in a Vite browser bundle without a proxy/service).

| Library | Song / Artist Search | Albums (`MPREb_`) | Playlists (`OLAK5uy_` / `VLPL`) | Video IDs & Art | Browser vs. Runtime | Maintenance & Reliability |
|---|---|---|---|---|---|---|
| **`ytmusicapi`** *(Python)* | Documented (`filter="songs"`, `"artists"`) | **Yes (`MPREb_`)** via `get_album()` | Yes (`VLPL...` / `OLAK5uy_`) | Yes (incl. Topic metadata) | **Python backend only** | Most actively maintained YTM library; still breaks on InnerTube schema shifts & datacenter IP blocks |
| **`youtubei.js`** *(JS/TS)* | Documented | **Yes (`MPREb_`)** | Yes | Yes | Node.js primarily (browser requires CORS proxy) | Very active repo; high API surface; frequent patches when YouTube updates player/client tokens |
| **Python `innertube`** | Low-level raw JSON | Raw payload only | Raw payload only | Manual parsing | **Python backend only** | High custom maintenance (no high-level music schema helpers) |
| **`brohoya/ytm-api`** *(TS/Node)* | Documented | Documented | Documented | Yes | **Node.js backend only** | Smaller community than `ytmusicapi`/`youtubei.js`; slower breakage recovery |

**Key Distinction:**
- **`MPREb_...`** is YouTube Music's internal album `browseId` (accepted by InnerTube `browse`, **not** by official `playlistItems.list`).
- **`OLAK5uy_...`** is the paired YouTube album **playlist ID** (accepted directly by official **`playlistItems.list`**!).

---

## 3. Community Discovery APIs *(Documented Status — NOT relied on live)*

| Provider | Public Endpoints | Search & Playlists | Video IDs | CORS | Reliability & Terms |
|---|---|---|---|---|---|
| **Invidious** | Shrunk severely (only a few active nodes, e.g. `inv.nadeko.net`, `invidious.nerdvpn.de`, `invidious.tiekoetter.com`) | `/api/v1/search`, `/api/v1/playlists/:id` | Yes | Varies by host | **Poor on public nodes:** maintainers explicitly advise self-hosting; frequent `429`/bot blocks & stale-node breakage |
| **Piped** | More mirrors than Invidious, still volatile | `/search`, `/playlists/:id` | Yes | Usually `*` on enabled API hosts | **Unstable on public nodes:** relies on `NewPipeExtractor`; individual nodes degrade under YouTube anti-bot filters |

Both carry **no uptime SLA** and are **not suitable** as an assumed dependency for a reliable music app.

---

## 4. Commercial Search Providers *(Documented Pricing — Backend Mandatory)*

| Provider | Accuracy & Indian Coverage | Topic Channel / Original Match | Free Allowance | Paid Pricing | Backend Required? |
|---|---|---|---|---|---|
| **SerpApi YouTube Search** | High (mirrors live YouTube SERP incl. `gl=in`) | Shows exact channel title & duration; ranker filters Topic/VEVO | **250 searches/mo** (50/hr, no CC; 1h cached free) | **$25/mo** (1k), **$75/mo** (5k), **$150/mo** (15k) | **Yes** (secret API key) |
| **DataForSEO YouTube SERP** | High (geo-targeted YouTube SERP) | Returns `video_id`, channel name, duration, thumbnail | Trial credit only (**$50 minimum deposit**; balance never expires) | **$0.60/1k** (Std ~5m), **$1.20/1k** (Priority ~1m), **$2.00/1k** (Live ~6s) | **Yes** (secret auth) |

**Single-user math:** For 1 person, **250 free SerpApi searches/month** + a **30-day `localStorage` cache** covers ~8 brand-new uncached lookups **every single day** *on top of* YouTube Data API's `100/day` `search_list` cap — effectively **$0/month**.

---

## 5. Head-to-Head Summary

| Criterion | Official YT v3 + Cache | `ytmusicapi` / `youtubei.js` | Invidious / Piped Public | SerpApi (Free Tier) | DataForSEO |
|---|---|---|---|---|---|
| **Recurring Cost (1 user)** | **`$0`** | `$0` (needs local proc) | `$0` | **`$0`** (≤250/mo) | `$50` upfront |
| **Frontend-Only Compatible?** | **Yes** | No | Partially | No | No |
| **ToS / Policy Safety** | **Safe** | Risk (unofficial) | Risk (proxy) | Commercial API | Commercial API |
| **Zero-Maintenance Stability** | **High** | Medium-Low | Very Low | **High** | **High** |
| **Best Role** | **Primary** | *Not recommended for deployed app* | *Avoid* | **Optional overflow backup** | *Overkill for 1 user* |
