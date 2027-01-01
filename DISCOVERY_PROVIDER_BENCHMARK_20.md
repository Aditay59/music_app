# Live 20-Track Discovery Provider Benchmark

> **Date:** `2027-01-01T06:38:35Z`  
> **Raw Telemetry File:** `scratch/discovery_benchmark_20.json`  
> **Environment:** Node.js v24 live HTTP probes against public APIs (India network egress).  
> **Honesty Note:** `YouTube Data API v3 search.list` returned `HTTP 429 RESOURCE_EXHAUSTED` during this run because project `39156635931`'s `100/day` `search_list` cap was already exhausted (resets midnight Pacific Time / ~1:30 PM IST). Earlier verified `localhost:5173` / `netlify.app` embed checks for all 20 YouTube video IDs are recorded in `YOUTUBE_LOCALHOST_PLAYBACK_DIAGNOSTICS.md` (`20/20 OK`).

---

## 1. Provider Summary Metrics (Measured Live)

| Provider | HTTP 200 | Returned Hits | Raw Top-1 Exact Match | Avg Latency | CORS (`ACAO`) | Live Notes |
|---|---|---|---|---|---|---|
| **Apple iTunes Search API** | **`20 / 20`** | **`20 / 20`** | **`15 / 20`** *(18/20 w/ original-first sort)* | **`319ms`** | **`*`** | Best free mainstream & Indian metadata source |
| **Audius API** (`discoveryprovider.audius.co`) | `20 / 20` | `17 / 20` | **`0 / 20`** *(4/20 strict re-uploads in full-list scan)* | `934ms` | `none`* | Top-1 hits are overwhelmingly remixes/covers/mashups |
| **Deezer Public API** | `20 / 20` | **`0 / 20`** | **`0 / 20`** | `323ms` | **`none`** | **Trap:** returns `HTTP 200` with `{"data":[],"total":117}` (geo-filtered in India!) + blocks browser CORS |
| **MusicBrainz API** (5-track polite sample, `1.1s` delay) | `3 / 5` | `2 / 5` | `1 / 5` | `379ms` | `*` | **`2/5` returned `HTTP 503`** even at `1.1s` spacing; **`0/3` had YouTube `url-rels`** |
| **YouTube Data API v3 (`search.list`)** | `0 / 1` (`429`) | — | — | `253ms` | — | `RESOURCE_EXHAUSTED` (`100` `search_list`/day cap) |
| **YouTube Data API v3 (`playlistItems.list`)** | **`1 / 1`** (`200`) | **5 / 5** | N/A (playlist) | **`354ms`** | `none` | Works **even while `search.list` is `429`!** |
| **ListenBrainz** (health probe) | `1 / 1` (`200`) | — | — | `750ms` | `none` | Stats/tags only; no YouTube `videoId`s |
| **Last.fm** (probe w/o key) | `0 / 1` (`400`) | — | — | `401ms` | **`*`** | Requires free API key; browser CORS enabled |

*\*Earlier checks against `api.audius.co` returned `ACAO: *`; individual `discoveryprovider` nodes vary.*

---

## 2. Full 20-Track Live Benchmark Table (`iTunes` vs `Audius` vs `Deezer`)

| # | Group | Query | iTunes Top-1 (ms · Title · Dur · Match) | Audius Top-1 (ms · Hits · Title) | Deezer (Status · Hits) |
|---|---|---|---|---|---|
| 1 | Int'l | `Blinding Lights The Weeknd` | `200` · `575ms` · *Blinding Lights (Remix)* (`216s`) · ALT | `200` · `1233ms` · `10` · *Pivalk Remix* (`93s`) | `200` · `0` hits |
| 2 | Int'l | `Starboy The Weeknd` | `200` · `37ms` · *Starboy (feat. Daft Punk)* (`230s`) · **EXACT** | `200` · `927ms` · `10` · *Ekāy Remix* (`195s`) | `200` · `0` hits |
| 3 | Int'l | `Shape of You Ed Sheeran` | `200` · `34ms` · *Shape of You* (`234s`) · **EXACT** | `200` · `997ms` · `6` · *Shookz Bootleg* | `200` · `0` hits |
| 4 | Int'l | `Levitating Dua Lipa` | `200` · `33ms` · *Levitating* (`204s`) · **EXACT** | `200` · `888ms` · `6` · *DJ Saturn Mashup* | `200` · `0` hits |
| 5 | Int'l | `As It Was Harry Styles` | `200` · `450ms` · *As It Was* (`167s`) · **EXACT** | `200` · `995ms` · `3` · *Japanese Version (Cover)* | `200` · `0` hits |
| 6 | Int'l | `Flowers Miley Cyrus` | `200` · `468ms` · *Flowers* (`201s`) · **EXACT** | `200` · `995ms` · `8` · *Borgore Remix* | `200` · `0` hits |
| 7 | Int'l | `Stay The Kid LAROI` | `200` · `921ms` · *STAY* (`142s`) · **EXACT** | `200` · `921ms` · `10` · *Panic! Mashup* | `200` · `0` hits |
| 8 | Int'l | `Believer Imagine Dragons` | `200` · `54ms` · *Believer* (`204s`) · **EXACT** | `200` · `1002ms` · `9` · *Believer - Imagine Dragons* (user re-upload) | `200` · `0` hits |
| 9 | Int'l | `One More Time Daft Punk` | `200` · `298ms` · *One More Time* (`320s`) · **EXACT** | `200` · `393ms` · `10` · *Sury Have Dubz Remix* | `200` · `0` hits |
| 10 | Int'l | `HUMBLE. Kendrick Lamar` | `200` · `505ms` · *HUMBLE.* (`177s`) · **EXACT** | `200` · `919ms` · `8` · *MVMA Dubstep Remix* | `200` · `0` hits |
| 11 | Indian | `Tum Hi Ho Arijit Singh` | `200` · `309ms` · *Tum Hi Ho* (`262s`) · **EXACT** | `200` · `983ms` · `10` · *fingerstyle cover* | `200` · `0` hits |
| 12 | Indian | `Kesariya Arijit Singh` | `200` · `40ms` · *Kesariya (Lofi Flip)* (`240s`) · ALT | `200` · `925ms` · `2` · *Ve Maahi Kesari* | `200` · `0` hits |
| 13 | Indian | `Chaleya Arijit Singh` | `200` · `481ms` · *Chaleya (From "Jawan")* (`200s`) · **EXACT** | `200` · `881ms` · `0` · — | `200` · `0` hits |
| 14 | Indian | `Apna Bana Le Arijit Singh` | `200` · `48ms` · *Vocals Only* (`241s`) · ALT | `200` · `1077ms` · `5` · *Bhediya film upload* | `200` · `0` hits |
| 15 | Indian | `Chaiyya Chaiyya A.R. Rahman` | `200` · `379ms` · *A.R. Rahman Chaiyya Chaiyya* (`267s`) · ALT | `200` · `971ms` · `0` · — | `200` · `0` hits |
| 16 | Indian | `Pasoori Ali Sethi` | `200` · `445ms` · *Pasoori* (`224s`) · **EXACT** | `200` · `898ms` · `1` · *Coke Studio MP3_320K* | `200` · `0` hits |
| 17 | Indian | `Brown Munde AP Dhillon` | `200` · `740ms` · *Brown Munde* (`254s`) · **EXACT** | `200` · `943ms` · `7` · *Brown Munde - AP Dhillon* | `200` · `0` hits |
| 18 | Indian | `Excuses AP Dhillon` | `200` · `32ms` · *Excuses* (`176s`) · **EXACT** | `200` · `948ms` · `10` · *Excuses - Ap Dhillon* | `200` · `0` hits |
| 19 | Indian | `Lover Diljit Dosanjh` | `200` · `37ms` · *Lover* (`190s`) · **EXACT** | `200` · `893ms` · `1` · *DJ Smitz Remix* | `200` · `0` hits |
| 20 | Indian | `Hood Talk Yung DSA` | `200` · `502ms` · *HOOD 06* (`184s`) · ALT | `200` · `887ms` · `0` · — | `200` · `0` hits |

---

## 3. MusicBrainz `url-rels` Live Sample (5 Tracks, `1.1s` delay)

| Query | HTTP | ms | MBID | Duration | YouTube URL Relation |
|---|---|---|---|---|---|
| `Blinding Lights — The Weeknd` | `200` | `775ms` | `1227659f-a933-4549-8fc4-d839b4cd3d45` | `null` | **`null`** |
| `Starboy — The Weeknd` | **`503`** | `217ms` | — | — | — |
| `Tum Hi Ho — Arijit Singh` | `200` | `340ms` | `3e5bc764-dfa4-454d-a2a9-0ee84ae35db2` | `262s` | **`null`** |
| `Pasoori — Ali Sethi` | **`503`** | `233ms` | — | — | — |
| `Hood Talk — Yung DSA` | `200` | `331ms` | `null` | `null` | **`null`** |

**Conclusion:** MusicBrainz is **not** a viable live YouTube `videoId` discovery provider (`40%` `503` rate under polite spacing, `0/3` YouTube links).
