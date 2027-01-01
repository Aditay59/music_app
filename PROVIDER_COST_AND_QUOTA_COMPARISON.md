# Provider Cost, Quota & Rate-Limit Comparison

> **Date:** 2027-01-01  
> All pricing and free-tier numbers come directly from each provider's published documentation (verified `2027-01-01`).

---

## 1. Free Tiers, Pricing & Daily/Monthly Limits

| Provider | Auth / Account | Free Allowance | Paid Pricing | Rate / Quota Limits | Browser Direct? | Backend Needed? |
|---|---|---|---|---|---|---|
| **YouTube Data API v3** | Google Cloud API key | **Free (`$0`)** | No paid tier (quota request/audit only) | **`100` `search_list`/day** on project `39156635931` (`10,000` general units/day; `playlistItems.list` = **1 unit / 50 songs**) | Yes (HTTP-referrer restricted) | No (optional shared cache) |
| **YouTube IFrame Player API** | None | **Free, unlimited playback** | `$0` | No daily playback quota | **Yes** | No |
| **Apple iTunes Search API** | None | **Free, unlimited** | `$0` | Soft fair-use throttling (~20 req/min documented) | Yes (needs proxy UA on iOS Safari) | Proxy only (already built) |
| **Audius Public API** | None (`app_name`) | **Free, unlimited** | `$0` | Fair-use | Yes (`api.audius.co` has `ACAO: *`) | No |
| **MusicBrainz API** | None (custom `User-Agent`) | **Free** | `$0` | **`1 req/sec`** hard cap (returned `503` at `1.1s` in test) | No (`User-Agent` blocked) | Yes |
| **Deezer Public API** | None | **Free** | `$0` | ~50 req / 5s soft cap; **geo-filtered in IN** | **No** (`ACAO: null`) | Yes |
| **Last.fm API** | Free API key | **Free** | `$0` | `5 req/sec` per IP/key | Yes (`ACAO: *`) | Optional (hide key) |
| **ListenBrainz API** | None (read) | **Free** | `$0` | ~`1 req/sec` writes | Mixed (`ACAO: none` on `lb-radio`) | Recommended |
| **Spotify Web API** | Dev app + **Premium owner** | Sandbox (max 5 users) | N/A | Dynamic `429` limits; extended quota restricted | PKCE | Optional |
| **SerpApi (YouTube)** | API key | **250 searches/mo** (no CC, 50/hr) | **$25/mo** (1k), **$75/mo** (5k), **$150/mo** (15k) | 50/hr on free tier; 1h cached free | **No** | **Yes** |
| **DataForSEO (YouTube SERP)** | Account + **$50 min deposit** | Trial credit only | **$0.60/1k** (Std ~5m), **$1.20/1k** (Priority ~1m), **$2.00/1k** (Live ~6s) | Balance never expires | **No** | **Yes** |
| **Brave Search Video API** | API key + **credit card** | **$5/mo free credit** (~1k req/mo) | **$5.00 / 1,000 req** | Shared pool w/ web/news/images | **No** | **Yes** |
| **RapidAPI Unofficial YT** | RapidAPI key | Typically `100/day` or `100–1k/mo` | **$10–$30+/mo** | Varies by vendor | **No** | **Yes** |
| **Invidious / Piped Public** | None | Free | `$0` | Heavy YouTube `429`/bot blocks | Varies | Unreliable |
| **`ytmusicapi` / `youtubei.js` / `yt-dlp`** | None (public) | Free | `$0` | Cloud IP blocks & YouTube anti-bot | No | **Yes** (high risk) |

---

## 2. Effective Cost Per 1,000 Song → Video ID Lookups

| Strategy | Cost / 1k Lookups | Compliance | Notes |
|---|---|---|---|
| **VibeStream `playlistItems.list` + 30d `localStorage` cache** | **`$0.00`** (`20` general units!) | **Official (Class A)** | `1` unit loads **50** songs! |
| **VibeStream 1-call album resolver (`search.list?type=playlist` → `playlistItems.list`)** | **`$0.00`** (~`80–100` `search_list` calls for 1,000 songs) | **Official (Class A)** | **10×–20× quota savings** over per-track search |
| **YouTube Data API v3 quota increase request** | **`$0.00`** | **Official (Class A)** | Cleanest long-term free fix once approved |
| **DataForSEO Live Mode** | **`$2.00 / 1k`** (`$0.60` async) | Commercial (Class B) | Lowest per-request commercial cost, `$50` min deposit |
| **Brave Video Search** | **`$5.00 / 1k`** (`$5` free/mo) | Commercial (Class B) | Web video URLs (less YouTube-specific than SerpApi/DataForSEO) |
| **SerpApi** | **`$25.00 / 1k`** (250 free/mo) | Commercial (Class B) | Cleanest developer UX & free monthly sandbox |

---

## 3. Quota Multiplier Effect for a Personal App (You + 3 Friends)
With VibeStream's current **`localStorage` 30-day cache** + **1-call album resolver** + **`0`-search-quota Home shelves**:
- **Day 1 (cold cache):** ~10 searches + 2 albums = `12` `search_list` calls (**88% quota remaining!**).
- **Day 2–30 (warm cache):** Replaying the same 50–100 favorites costs **`0` `search_list` calls**.
- **Adding a shared Supabase/Firebase cache** cuts duplicate lookups across all 4 devices by another **~3×–4×**!
