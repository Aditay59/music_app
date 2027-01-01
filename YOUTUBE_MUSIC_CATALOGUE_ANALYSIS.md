# YouTube Music Catalogue Analysis (`MPREb_` & Official vs. Unofficial Access)

> **Date:** 2027-01-01  
> **Scope:** Research & architecture analysis only. Zero undocumented endpoints integrated into VibeStream.

---

## 1. YouTube Music Identifier Taxonomy

| Prefix / Format | Meaning | Official YouTube Data API v3 Support |
|---|---|---|
| **`11-char videoId`** (e.g. `fHI8X4OXluQ`) | Single song / music video / Topic upload | **Full:** `videos.list`, `search.list`, official IFrame embed |
| **`PL...`** (e.g. `PL4fGSI1pDJn4pTWyM3t61lOyZ6_4jcNOw`) | Public user or official YouTube playlist | **Full:** `playlists.list` + `playlistItems.list` (**1 unit / 50 tracks, `0` `search_list` quota**) |
| **`OLAK5uy_...`** | Official YouTube Music auto-generated **album playlist** | **Full via `playlistItems.list`!** (1 `search.list?type=playlist` call discovers it, or paste URL directly for `0` search quota) |
| **`MPREb_...`** (e.g. `MPREb_QBCoeKjJUei`) | YouTube Music **album browse ID** (`music.youtube.com/browse/MPREb_...`) | **Not supported** by official REST API (`youtubei/v1/browse` only) |
| **`VLPL...` / `VLOLAK5uy_...`** | Internal YTM browse wrapper around a playlist ID | Strip `VL` prefix → works in official `playlists.list` / `playlistItems.list` |
| **`UC...`** | Artist channel ID / Official Artist Channel / Topic channel | **Full:** `channels.list` + `search.list?channelId=...` |

---

## 2. The `MPREb_` Album ID Observed on ListenFree
Earlier live verification confirmed:
- `https://listenfree.in/album/yt-MPREb_QBCoeKjJUei` uses `yt-` as ListenFree's internal namespace prefix.
- `https://music.youtube.com/browse/MPREb_QBCoeKjJUei` returned `HTTP/2 200` directly on YouTube Music.
- **`MPREb_` is NOT a video ID and NOT directly accepted by `playlistItems.list`.**
- Passing an `MPREb_` ID to retrieve its complete tracklist requires either:
  1. Unofficial InnerTube browsing (`ytmusicapi.get_album("MPREb_...")`, `youtubei.js`, etc. — **Class D, ToS risk**), **OR**
  2. Finding its paired **`OLAK5uy_...` playlist ID** via official YouTube Data API v3 (`search.list?type=playlist`, **1 call per album**) and calling **`playlistItems.list`** (**0 extra `search_list` quota for all 10–50 songs!**).

---

## 3. Official Topic Channels vs. Music Videos
- Auto-generated **`<Artist> - Topic`** channels are distributed by record labels (DistroKid, TuneCore, Believe, Sony, Universal, T-Series, etc.) with:
  - Exact studio audio duration (matches iTunes within `±3s`).
  - Clean album metadata inside the video description (`Provided to YouTube by ... · Album`).
- Official **`VEVO`**, **artist channels**, and **major Indian labels** (`T-Series`, `Sony Music India`, `Zee Music Company`, `YRF`, `Saregama`) publish music videos that sometimes include intro/outro skits (`+10s` to `+45s` longer than studio audio).
- **Important Caveat:** Not every YouTube Music album track allows third-party embedding (`Error 101/150`). Earlier 20-track verification also confirmed YouTube blocks `16/20` music embeds on **raw IPv4 origins** (`127.0.0.1`, `192.168.x.x`) while allowing `20/20` on **`http://localhost:5173/`** and **`https://simplemusic-app.netlify.app/`**.

---

## 4. Which Sources Return Each Identifier Directly?

| Source | Returns `videoId`? | Returns `OLAK5uy_` / `PL...`? | Returns `MPREb_`? | Official / Compliant? |
|---|---|---|---|---|
| **YouTube Data API v3** | Yes | **Yes** | No | **Yes (Class A)** |
| **Apple iTunes Search API** | No | No | No | **Yes (Class A)** |
| **MusicBrainz (`url-rels`)** | Rare (`0/3` tested) | No | No | **Yes (Class A)** |
| **SerpApi / DataForSEO** | Yes | Sometimes in playlist results | No | Commercial (Class B) |
| **`ytmusicapi` / `youtubei.js`** | Yes | Yes | **Yes** | **No (Class D — unofficial)** |
| **Invidious / Piped public** | Yes | Yes (`PL...`) | No | **No (Class E — proxy)** |

---

## 5. Practical Takeaway for VibeStream
You do **NOT** need unofficial `MPREb_` scraping to get 10×–20× quota savings on albums!  
Using the official **`search.list?type=playlist` → `playlistItems.list` → `localStorage` 30-day cache** pipeline gives you complete tracklists and `videoId`s for every album at **1 single `search_list` call per album** — 100% inside YouTube's official API.
