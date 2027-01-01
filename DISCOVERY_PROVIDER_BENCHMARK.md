# Discovery Provider Benchmark — Single-User Scope (20 Tracks)

> **Date:** 2027-01-01  
> **Source Telemetry:** `scratch/discovery_benchmark_20.json` + earlier verified `YOUTUBE_LOCALHOST_PLAYBACK_DIAGNOSTICS.md`.  
> **Verification Boundary:** Only **official, permitted public APIs** were executed live. Unofficial InnerTube clients (`ytmusicapi`, `youtubei.js`, `innertube`, `ytm-api`), community proxies (`Invidious`, `Piped`), and paid unauthenticated commercial APIs (`SerpApi`, `DataForSEO`) are marked clearly as **not live-benchmarked** rather than fabricating scores.

---

## 1. Live-Verified Summary Metrics

| Provider | Live Status | Search Success | Exact Raw Top-1 | Video IDs? | Album / Playlist | Avg Latency | CORS | Rate Limit |
|---|---|---|---|---|---|---|---|---|
| **Apple iTunes Search** | **Live Tested** | **`20 / 20`** | **`15 / 20`** *(18/20 w/ original sort)* | No | Albums: **Yes** / Playlists: No | **`319ms`** | **`*`** | Unlimited fair-use |
| **Audius API** | **Live Tested** | `17 / 20` | **`0 / 20`** *(4/20 strict re-uploads)* | No (native audio) | Albums: No / Playlists: Yes | `934ms` | `*` on `api.audius.co` | Fair-use |
| **YouTube v3 `search.list`** | **Live Checked** | `429` today* | *Earlier `20/20` OK on `localhost` / Netlify* | **Yes** | **Yes** (`OLAK5uy_` / `PL...`) | `253ms` | Yes (ref-restricted) | **`100/day`** default |
| **YouTube v3 `playlistItems.list`** | **Live Tested** | **`HTTP 200`** | N/A (playlist tracks) | **Yes** | **Yes (`50` tracks/call)** | **`354ms`** | Restricted key | `1` gen. unit / 50 songs |
| **Deezer Public API** | **Live Tested** | **`0 / 20`** *(IN geo-block)* | `0 / 20` | No | Docs only | `323ms` | **`null` (blocked)** | ~50 req / 5s |
| **MusicBrainz (5-track)** | **Live Tested** | `3 / 5` `200`, `2 / 5` `503` | `1 / 5` | **`0 / 3`** `url-rels` | Albums: Yes | `379ms` | `*` *(UA blocked)* | `1 req/sec` |

*\*`search.list` resets daily at midnight Pacific Time (~1:30 PM IST). Earlier verified `videoId` playback matrix on `http://localhost:5173/` and `https://simplemusic-app.netlify.app/` passed **`20 / 20`** (`YOUTUBE_LOCALHOST_PLAYBACK_DIAGNOSTICS.md`).*

---

## 2. Key 9-Track Spot Check (Verified Live Data)

| Track | iTunes Top-1 (Live) | Audius Top-1 (Live) | Verified YT Video ID *(prior run)* | YT Embed (`localhost:5173` / Netlify) |
|---|---|---|---|---|
| **Blinding Lights — The Weeknd** | `200` · `575ms` · *Remix* (`216s`, ALT; fixed w/ `limit≥20`) | `200` · `1233ms` · `10` hits · *Pivalk Remix* | `fHI8X4OXluQ` (`TheWeekndVEVO`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Starboy — The Weeknd** | `200` · `37ms` · *Starboy (feat. Daft Punk)* (`230s`, **EXACT**) | `200` · `927ms` · `10` hits · *Ekāy Remix* | `plnfIj7dkJE` (`The Weeknd - Topic`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Flowers — Miley Cyrus** | `200` · `468ms` · *Flowers* (`201s`, **EXACT**) | `200` · `995ms` · `8` hits · *Borgore Remix* | `G7KNmW9a75Y` (`MileyCyrusVEVO`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Tum Hi Ho — Arijit Singh** | `200` · `309ms` · *Tum Hi Ho* (`262s`, **EXACT**) | `200` · `983ms` · `10` hits · *fingerstyle cover* | `BjL7AuPsmEk` (`Arijit Singh - Topic`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Kesariya — Arijit Singh** | `200` · `40ms` · *Lofi Flip* (`240s`, ALT; fixed w/ `limit≥20`) | `200` · `925ms` · `2` hits · *Ve Maahi Kesari* | `6mr4cYJ7yew` (`Sony Music India`) | **OK** |
| **Chaleya — Arijit Singh** | `200` · `481ms` · *Chaleya (From "Jawan")* (`200s`, **EXACT**) | `200` · `881ms` · `0` hits | `VAdGW7QDJiU` (`T-Series`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Brown Munde — AP Dhillon** | `200` · `740ms` · *Brown Munde* (`254s`, **EXACT**) | `200` · `943ms` · `7` hits · *AP Dhillon upload* | `YBTVJ_jWIGk` (`Release - Topic`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Excuses — AP Dhillon** | `200` · `32ms` · *Excuses* (`176s`, **EXACT**) | `200` · `948ms` · `10` hits · *Ap Dhillon upload* | `vX2cDW8LUWk` (`Intense`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |
| **Hood Talk — Yung DSA** | `200` · `502ms` · *HOOD 06* (`184s`, ALT — missed) | `200` · `887ms` · `0` hits | `D72IGt5CYl4` (`YUNG DSA`) | **OK** (`UNPLAYABLE` on `127.0.0.1`) |

*(Full 20-track table: see `DISCOVERY_PROVIDER_BENCHMARK_20.md`.)*

---

## 3. Non-Benchmarked Providers (Capability Matrix — No Fabricated Timings)

| Provider | Why Not Live-Benchmarked | Verified Public / Policy Constraints |
|---|---|---|
| `ytmusicapi` / Python `innertube` | Python-only, undocumented InnerTube protocol (`youtubei`) | Require backend runtime; ToS risk; cloud IP blocks |
| `youtubei.js` / `brohoya/ytm-api` | Undocumented InnerTube protocol (`youtubei`) | CORS/Node runtime; ToS risk; breakage on YouTube updates |
| **Invidious / Piped public** | Public volunteer proxies with frequent bot blocks | No SLA; maintainers advise self-hosting |
| **SerpApi / DataForSEO** | Require paid/registered server-side API keys | Documented pricing & 250/mo free SerpApi tier verified |
