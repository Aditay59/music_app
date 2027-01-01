# YouTube Music Discovery Providers — Complete Technical Investigation

> **Date:** 2027-01-01  
> **Scope:** Investigation & technical evaluation ONLY. **No VibeStream app code was modified or new providers integrated.**  
> **Companion Reports:** `YOUTUBE_MUSIC_CATALOGUE_ANALYSIS.md`, `DISCOVERY_PROVIDER_BENCHMARK_20.md`, `PROVIDER_COST_AND_QUOTA_COMPARISON.md`, `VIBESTREAM_DISCOVERY_ARCHITECTURE.md`.

---

## 1. Risk Classification Legend
- **A — Official & Documented:** Sanctioned public API with documented terms and predictable stability.
- **B — Commercial Third-Party Search:** Paid/freemium search API wrapping SERP or web search results.
- **C — Open-Source Client / CLI:** Local tool or library operating outside an official Google Cloud quota (often scrapes or invokes internal endpoints).
- **D — Unofficial Internal Protocol (`youtubei`):** Reverse-engineers Google's private InnerTube API (`music.youtube.com/youtubei/v1/*`). Violates YouTube ToS; fragile to silent payload changes.
- **E — Public Community Proxy:** Volunteer-run Invidious / Piped instances. Unreliable uptime, frequent bot checks / HTTP 429s, policy varies per host.

---

## 2. Individual Provider Evaluations (All 20 Sources)

### A. Official Sources

#### 1. YouTube Data API v3 (`Class A`)
- **Docs:** https://developers.google.com/youtube/v3
- **Capabilities Verified:** Song search (`search.list`), video search, album/playlist search (`type=playlist`), playlist contents (`playlistItems.list`), durations & embeddability (`videos.list`), channel names, artwork, country/language targeting (`regionCode`, `relevanceLanguage`), pagination (`pageToken`). Does **not** expose YouTube Music `MPREb_` album browse IDs directly.
- **Auth & Live Status:** Requires Google Cloud API key (`VITE_YOUTUBE_API_KEY`). **Live check (`2027-01-01 06:38 UTC`):**
  - `search.list`: **`HTTP 429 RESOURCE_EXHAUSTED`** (project `39156635931` capped at **`100` `Search Queries per day`**, `defaultSearchListPerDayPerProject`).
  - `playlistItems.list` (`PL4fGSI1pDJn4pTWyM3t61lOyZ6_4jcNOw`): **`HTTP 200` (`354ms`, 5 items)** — uses general quota (**1 unit per 50 items**), NOT `search_list`!
- **CORS / Browser:** Works directly from browser with HTTP-referrer-restricted key.
- **Score Summary:** Accuracy `9` · Coverage `10` · Indian `10` · Albums `7` (`OLAK5uy_` playlists) · Playlists `10` · Speed `9` · Reliability `9` (subject to quota) · Cost `7` (free with strict cap) · Ease `10`.

#### 2. Apple iTunes Search API (`Class A`)
- **Docs:** https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/
- **Capabilities Verified:** Song, artist, album search + full album tracklist (`/lookup?id={collectionId}&entity=song`), duration, 600×600 artwork, 30s M4A `previewUrl`. **No YouTube video IDs, no YouTube Music IDs, no user playlists.**
- **Auth & Live Status:** Zero API key, anonymous public access. **Live 20-track check:** `20/20 HTTP 200`, `20/20` hits, `15/20` exact raw top-1 (`18/20` after VibeStream's `limit>=20` original-first sort), avg **`319ms`**, `ACAO: *`.
- **Browser Caveat:** iOS Safari needs `User-Agent: VibeStream/1.0` via proxy (already handled by Vite/Netlify proxies).
- **Score Summary:** Accuracy `9` · Coverage `9` · Indian `9` · Albums `9` · Playlists `1` · Speed `10` · Reliability `10` · Cost `10` · Ease `10`.

#### 3. Audius API (`Class A`)
- **Docs:** https://docs.audius.co/api/
- **Capabilities Verified:** Track search, trending, track stream URLs + mirrors (`HTTP 206` byte-range seekable), durations, artwork, artist handle. **No YouTube video IDs, weak mainstream/original studio album catalogue.**
- **Auth & Live Status:** Zero key (`app_name=VibeStream`). **Live 20-track check (`discoveryprovider.audius.co`):** `20/20 HTTP 200`, `17/20` returned hits, **`0/20` exact original artist top-1** (predominantly remixes/bootlegs/covers; strict matching in earlier pass matched `4/20` user re-uploads), avg **`934ms`**. Note: `api.audius.co` returns `ACAO: *`, whereas `discoveryprovider.audius.co` returned `ACAO: none` on the tested node.
- **Score Summary:** Accuracy `4` · Coverage `4` · Indian `3` · Albums `2` · Playlists `5` · Speed `6` · Reliability `7` · Cost `10` · Ease `9`.

#### 4. MusicBrainz API (`Class A`)
- **Docs:** https://musicbrainz.org/doc/MusicBrainz_API
- **Capabilities Verified:** Canonical recording/release/artist MBIDs, ISRC, durations, optional community `url-rels`. No artwork natively (requires Cover Art Archive). **No YouTube Music `MPREb_` IDs or reliable YouTube `videoId`s.**
- **Auth & Live Status:** Requires custom `User-Agent` (browsers block setting `User-Agent` in `fetch()`) and strict **`1 req/sec`**. **Live 5-track sample (1.1s spacing):** `2/5` **still returned `HTTP 503`** (`Starboy`, `Pasoori`); `3/5` `HTTP 200` (`Blinding Lights`, `Tum Hi Ho`, `Hood Talk` missed); **`0/3` had any YouTube URL relation (`ytUrl: null`)**.
- **Score Summary:** Accuracy `6` · Coverage `7` · Indian `4` · Albums `8` · Playlists `1` · Speed `4` · Reliability `4` · Cost `10` · Ease `3`.

---

### B. YouTube Music Unofficial Libraries (`Class D — Unofficial Internal Protocol`)

> **Compliance & Safety Note:** All libraries below reverse-engineer Google's private `youtubei/v1/*` InnerTube endpoints. **Not tested against live YouTube endpoints and NOT recommended for integration into VibeStream's deployed web app.** Facts below come from official public docs/repositories.

| Provider | Language | Auth | Browser Support | Documented Capabilities | Key Risks |
|---|---|---|---|---|---|
| **`ytmusicapi`** | Python | Anonymous works for public catalog; `browser.json` / OAuth for library | No (backend only) | Songs, videos, albums (`MPREb_` `browseId`), artists (`UC...`), playlists (`VLPL...`), lyrics, durations, artwork, `country`/`language` | Violates YouTube ToS; cloud IP blocks (AWS/Vercel/DO); account ban risk if cookies used; breaks silently on InnerTube changes |
| **Python `innertube`** | Python | Anonymous / optional headers | No (backend only) | Low-level InnerTube JSON client (requires manual response parsing) | High maintenance; same ToS + datacenter IP block risks |
| **`youtubei.js` (`innertube.js`)** | JS / TS | Anonymous / optional | Partial (needs CORS proxy in browser) | Full InnerTube wrapper (search, music, playlists, comments, streams) | High breakage rate; violates YouTube ToS; CORS blocks direct browser calls |
| **`AdrienMttn/ytmusic`** | Go | Anonymous (`innertube-go`) | Via self-hosted JSON backend | Lightweight Go wrapper exposing YouTube Music JSON endpoints | Small repo maintenance risk; ToS + datacenter IP blocking |
| **`brohoya/ytm-api` (`ytmusic-api`)** | TS / Node | Anonymous | No (Node backend only) | Songs, videos, albums, artists, playlists, lyrics | Unofficial scraping; fragile to YouTube schema updates; ToS violation |

---

### C. Alternative YouTube Search Providers

#### Invidious API (`Class E — Public Community Proxy`)
- **Docs:** https://docs.invidious.io/api/
- **Documented Capabilities:** Search videos/playlists/channels (`GET /api/v1/search`), durations, thumbnails, playlist contents, `videoId`s. **No native YouTube Music `MPREb_` album browse IDs.**
- **Reliability (2025–2026 Verified Status):** Public instance network has **shrunk drastically** due to YouTube's bot detection and `HTTP 429/400` IP blocks (only a few maintained nodes remain such as `inv.nadeko.net`, `invidious.nerdvpn.de`, `invidious.tiekoetter.com`). Maintainers explicitly recommend **self-hosting** rather than depending on public instances. Out-of-date nodes break within ~1 month whenever YouTube updates player JS.
- **Policy:** Violates YouTube ToS if operated as a quota bypass; unsuitable as production dependency for a web app.

#### Piped API (`Class E — Public Community Proxy`)
- **Repo:** https://github.com/TeamPiped/Piped
- **Documented Capabilities:** Uses Java `NewPipeExtractor` behind federated HTTP API (`/search`, `/playlists/{id}`), returning `videoId`s, durations, thumbnails, uploader names. Supports music-filtered search in some builds. **No native `MPREb_` album browse API.**
- **Reliability:** Slightly more resilient than Invidious via multi-region mirrors, yet individual public nodes regularly degrade under YouTube anti-bot checks. Not guaranteed SLA infrastructure.

#### `yt-dlp` (`Class C — Open-Source CLI`)
- **Repo:** https://github.com/yt-dlp/yt-dlp
- **Documented Capabilities:** `ytsearchN:"query"` with `--flat-playlist --dump-json` returns `id`, `title`, `channel`, `duration`, `thumbnails` quickly without extracting stream URLs.
- **Runtime Constraint:** **Cannot run in a browser or standard static Netlify frontend.** Requires a dedicated server/local Python runtime; cloud datacenter IPs hit YouTube bot challenges (`Sign in to confirm you're not a bot`) unless residential IPs are used.
- **Risk:** High maintenance, ToS non-compliance for quota circumvention.

---

### D. Commercial Search Providers (`Class B`)

| Provider | Free Tier (Verified Docs) | Paid Pricing | Latency / Mode | Browser / Backend | Returns YouTube `videoId`? |
|---|---|---|---|---|---|
| **SerpApi (YouTube Search API)** | **250 searches/mo** (50/hr, no credit card; identical 1h-cached queries free) | **$25/mo** (1,000), **$75/mo** (5,000), **$150/mo** (15,000) | Sync JSON (`~1–3s`) | **Backend required** (secret API key) | **Yes** (`video_results[].link` / ID, title, channel, length, thumbnail) |
| **DataForSEO (YouTube SERP API)** | Trial credit only (**$50 minimum deposit** to go live; no recurring free plan) | Pay-as-you-go: **$0.60 / 1k** (Standard ~5m), **$1.20 / 1k** (Priority ~1m), **$2.00 / 1k** (Live ~6s) | Async queue or ~6s Live | **Backend required** | **Yes** (`video_id`, title, channel, duration, thumbnail) |
| **Brave Search API (Video)** | **$5/mo recurring free credit** (~1,000 req/mo, **credit card required**) | **$5.00 / 1,000 req** | Sync JSON | **Backend required** (secret API key) | **Partial** (returns video URLs across the web incl. YouTube, not YouTube-exclusive or playlist-structured) |
| **RapidAPI YouTube APIs** | Varies by vendor (often `100/day` or `100–1,000/mo`) | Typically **$10–$30+/mo** | Sync JSON | **Backend required** | **Yes**, **but** most vendors are **unofficial scrapers** → extreme ToS & sudden breakage risk |

---

### E. Additional Metadata Providers (`Class A`)

| Provider | Auth | Live Check / CORS | YouTube `videoId`s? | Key Findings |
|---|---|---|---|---|
| **Deezer Public API** | None (public search) | **Live `20/20 HTTP 200`, `0/20` data returned!** Raw check: `{"data":[],"total":117}`, **`ACAO: null`** | No | Geo-restricted in India (`IN`) + lacks browser CORS headers. Unusable as client-side source here. |
| **Last.fm API** | Free API key | Probe `HTTP 400` (missing key), **`ACAO: *`**; **5 req/sec** | No | Useful only for scrobbling/tags/similar-artists metadata, not video IDs or playback. |
| **Spotify Web API** | OAuth / Client Creds (strict 2025/2026 sandbox rules) | Premium required for owner; max 5 users in dev mode; `/recommendations` & `/audio-features` restricted | No | Not viable for anonymous discovery or free full-length playback. |
| **ListenBrainz API** | None for public reads (polite `User-Agent`) | Probe **`HTTP 200` (`750ms`, `ACAO: none` on `lb-radio`)** | No | Open-source listening stats/tags; not a YouTube video ID search source. |

---

## 3. Master Provider Capability & Score Matrix

| Provider | Song Search | Video Search | Album Search | Playlist Search | Video IDs | Free Access | Reliability |
|---|---|---|---|---|---|---|---|
| YouTube Data API v3 | Yes | Yes | Yes (`OLAK5uy_`) | Yes (`PL...`) | **Yes** | Yes (`100` search/day, `10k` general) | High (quota-bound) |
| iTunes Search API | **Yes** | No | **Yes** | No | No | Yes (unlimited) | **Very High** |
| Audius API | Yes (indie/remixes) | No | No | Yes | No (native audio) | Yes | Medium |
| MusicBrainz API | Yes | No | Yes | No | Rare (`0/3` tested) | Yes (`1 req/s`) | Low-Medium (`503`s) |
| Deezer API | Geo-filtered (`0/20` IN) | No | Yes (docs) | Yes (docs) | No | Yes (no CORS) | Low (in IN) |
| Last.fm API | Yes (metadata) | No | Yes (metadata) | No | No | Yes (`5 req/s`) | High |
| ListenBrainz API | Stats/tags | No | No | Yes (community) | No | Yes | Medium-High |
| Spotify Web API | Yes (restricted) | No | Yes | Yes | No | Restricted sandbox | Medium |
| `ytmusicapi` / `ytm-api` / `youtubei.js` | Yes (unofficial) | Yes (unofficial) | Yes (`MPREb_`) | Yes (`VLPL...`) | Yes (unofficial) | Yes (no SLA) | Fragile (ToS risk) |
| Invidious / Piped public | Yes (unofficial) | Yes (unofficial) | No | Yes (unofficial) | Yes (unofficial) | Yes (unstable) | Very Low (bot blocks) |
| `yt-dlp` | Yes (CLI) | Yes (CLI) | Partial | Yes (CLI) | Yes (CLI) | Yes (server only) | Medium (IP blocks) |
| SerpApi | Partial | **Yes** | No | Limited | **Yes** | 250/mo | High |
| DataForSEO | Partial | **Yes** | No | Limited | **Yes** | Trial ($50 min) | High |
| Brave Search Video | No | Web video | No | No | Partial URLs | $5/mo credit (CC) | High |
| RapidAPI YT (various) | Varies | Yes | Varies | Varies | Yes (scraped) | Varies | Low-Medium |

### 1–10 Weighted Ratings (Evidence-Based)

| Provider | Accuracy | Coverage | Indian | Albums | Playlists | Speed | Reliability | Cost Eff. | Ease |
|---|---|---|---|---|---|---|---|---|---|
| **YouTube Data API v3** | 9 | 10 | 10 | 7 | 10 | 9 | 9* | 7 | 10 |
| **Apple iTunes Search API** | 9 | 9 | 9 | 9 | 1 | 10 | 10 | 10 | 10 |
| **Audius API** | 4 | 4 | 3 | 2 | 5 | 6 | 7 | 10 | 9 |
| **MusicBrainz API** | 6 | 7 | 4 | 8 | 1 | 4 | 4 | 10 | 3 |
| **Deezer API (from IN)** | 2 | 7 | 1 | 7 | 6 | 8 | 4 | 10 | 3 |
| **Last.fm API** | 7 | 8 | 6 | 7 | 1 | 8 | 8 | 9 | 8 |
| **SerpApi (YouTube)** | 8 | 10 | 9 | 4 | 5 | 7 | 9 | 6 | 7 |
| **DataForSEO (YouTube)** | 8 | 10 | 9 | 4 | 5 | 6 | 9 | 8 | 6 |
| **Brave Video Search** | 5 | 7 | 6 | 1 | 1 | 8 | 8 | 7 | 7 |
| **RapidAPI Unofficial YT** | 7 | 9 | 8 | 3 | 4 | 6 | 4 | 6 | 7 |
| **Invidious / Piped Public** | 6 | 8 | 7 | 2 | 6 | 3 | 2 | 9 | 4 |
| **`ytmusicapi` / `youtubei.js`** | 9 | 10 | 10 | 10 | 10 | 7 | 4 | 9 | 4 |

*\*YouTube Data API v3 reliability is 9/10 for uptime, strictly constrained by the `100/day` default `search_list` quota until increased or cached.*
