# Freefy Architecture Investigation & VibeStream Upgrade Analysis

> **Focus:** `SEARCH SONG → SELECT SONG → PLAY FULL-LENGTH MUSIC` using authorized, documented providers only.

---

## 1. Freefy Investigation (`https://freefy.app/`)

### Publicly Observable Product Experience
- Separates **metadata search** from **media playback**:
  - Search presents clean catalog entities (**Artists**, **Albums**, **Tracks** with numeric catalog IDs) rather than raw video search feeds — keeping Shorts, reaction clips, and spam re-uploads out of primary search results.
  - Selecting a track displays cover artwork, title, artist, album, lyrics preview, queue, and full-length playback.
- Monetized via visual banner/display ads instead of audio ad breaks.
- Publicly discussed sources include external third-party platforms (mainly **YouTube** and **SoundCloud** embeds/APIs) combined with music metadata catalogs.

### API Documentation Check (`https://freefy.app/api-docs`)
- Direct HTTP check returned **`HTTP/2 520`** (Cloudflare origin error — not publicly reachable).
- No public third-party developer documentation or open licensing terms were found confirming that Freefy permits external apps to consume its endpoints.
- **Decision:** **Do not integrate Freefy's internal/undocumented API.** Building on a consumer app's private backend risks sudden breakage, CORS/auth failures, and Terms of Service violations without granting music licensing rights.

---

## 2. Existing VibeStream Audit

| Area | Current Implementation |
| --- | --- |
| **Frontend Framework** | React `18.2.0` + Vite `4.4.5` + React Router `6.17.0` |
| **HTTP Client** | `axios` `1.5.1` + native `fetch` |
| **Database / Persistence** | Client-side only (`localStorage` for playlists metadata/preferences/last session/EQ/volume + IndexedDB via `src/utils/localAudioStore.js` for uploaded local audio files) |
| **Backend / Proxy** | Netlify serverless function (`netlify/functions/itunes.js`) rewriting `User-Agent` to prevent Apple's Akamai `301 -> musics://` Safari hijack; Vite dev proxy mirrors `/api/itunes/*` and `/api/lrclib/*` |
| **Metadata & Preview Provider** | Apple iTunes Search API (`src/services/itunesApi.js`) — 600×600 artwork, full track duration metadata, **30-second M4A previews** |
| **Full-Length Free Provider** | Audius public API (`src/services/audiusApi.js`) — full indie/remix/lo-fi streams with HTTP `206` mirror probing for seeking |
| **Full-Length Embed Provider** | Official YouTube Data API v3 + visible YouTube IFrame Player API (`src/services/youtubeApi.js`, `src/components/YouTubeFallbackModal.jsx`) with ranked matching, Shorts filtering, auto-skip on `100/101/150/153`, and manual `Prev`/`Next` version switching |
| **Optional Auth** | Spotify PKCE OAuth (`src/Spotify/Spotify.js`) — hidden behind Free Mode toggle; full playback still requires Spotify Premium |
| **State Management** | React Context (`PlayerContext.jsx`, `LocalLibraryContext.jsx`) |
| **UI / Audio Engine** | Persistent `<audio>` element (`crossOrigin="anonymous"`), Web Audio 5-band EQ + soft limiter, WavyTimeline, responsive desktop vinyl / mobile stacked card-deck swipe player, synced LRCLIB lyrics |
| **Environment Handling** | `.env` gitignored (`VITE_SPOTIFY_CLIENT_ID`, `VITE_SPOTIFY_REDIRECT_URI`, `VITE_YOUTUBE_API_KEY`); CI deploys via GitHub Actions to Netlify (`--no-build`) |

---

## 3. Authorized Provider Comparison

| Provider | Catalog Coverage | Full-Length Playback | Anonymous Access | Subscription Needed | Limitations |
| --- | --- | --- | --- | --- | --- |
| **Apple iTunes Search API** *(Active)* | Millions of mainstream tracks & albums | No (**30s preview only**) | Yes (no key) | No | Preview clips only; no full-length playback |
| **Audius Public API** *(Active)* | Indie, electronic, lo-fi, remixes, mashups | **Yes** (native `<audio>`, seekable, EQ works) | Yes (no key) | No | Limited mainstream label catalog |
| **YouTube IFrame Player API** *(Active)* | Broadest public catalog (official audio, lyric videos, indie/regional) | **Yes** (inside **visible** official IFrame player) | Yes (Data API key for search) | No | Player must stay visible (`≥ 200×200px`); some label uploads return error `101/150` (mitigated by ranked multi-candidate auto-fallback); free quota ~100 searches/day; Web Audio EQ cannot affect cross-origin iframe; iOS Safari may pause on screen lock |
| **Local Audio Files (IndexedDB)** *(Active)* | User's own MP3/M4A/FLAC files | **Yes** (offline, EQ works) | Yes | No | Requires user-supplied files |
| **Apple MusicKit JS** | Full Apple Music mainstream catalog | Yes (authorized users only) | Preview only | **Apple Music sub + \$99/yr Apple Dev account** | Not free/anonymous for full tracks |
| **Spotify Web Playback SDK** | Full Spotify mainstream catalog | Yes (authorized users only) | No | **Spotify Premium per listener** | Desktop-first; iOS Safari limitations |
| **Jamendo API** | Creative Commons indie/instrumental | Yes (native `<audio>`) | Yes (free client ID) | No | Not suitable for mainstream/regional hits |

---

## 4. Common Track Format & Song Matching Design

To avoid assuming every metadata source grants full-length playback, VibeStream uses `src/services/songMatcher.js` to expose explicit playback availability on every track:

```json
{
  "id": "unique-track-id",
  "title": "Song Title",
  "artist": "Artist Name",
  "album": "Album Name",
  "artworkUrl": "https://example.com/artwork.jpg",
  "durationMs": 210000,
  "previewUrl": "https://example.com/preview.m4a",
  "provider": "itunes",
  "providerTrackId": "it_123456",
  "playbackAvailability": "preview",
  "playbackProvider": "itunes",
  "playbackReference": "https://example.com/preview.m4a"
}
```

`playbackAvailability` values:
- **`full-audio`**: Full native `<audio>` stream (Audius, Local files).
- **`full-embed`**: Full playback inside an official visible embed player (YouTube IFrame).
- **`preview`**: Authorized short clip (iTunes 30s preview).
- **`unavailable`**: No playable source available.

### Matching & Ranking Rules (`src/services/youtubeApi.js`)
1. **Hard-filter noise:** Removes Shorts (`< 65s`, `#shorts`, `ytshorts`), WhatsApp status clips, ringtones, reactions, karaoke, guitar/piano tutorials, and 20m+ mixes (unless explicitly requested).
2. **Exact artist channel match:** Authoritative boost (`+26` exact artist channel, `+24` `- Topic` / `VEVO`).
3. **Token-based title matching:** Handles inverted `"Artist - Title"` vs `"Title Artist"` titles.
4. **Popularity & duration tie-breakers:** Batched `videos.list` (`1` quota unit total) fetches `viewCount` and ISO duration, rewarding studio duration matches within `±6s` (`+14`) and log-scaled view counts so official uploads rank above copycat fan channels.
5. **Runtime embed fallback:** On YouTube IFrame errors `100 / 101 / 150 / 153 / 2 / 5`, automatically advances to the next ranked candidate and displays the exact skip reason. Manual `Prev` / `Next` version buttons let users flip between candidates anytime.
6. **Referrer compliance:** `index.html` sets `<meta name="referrer" content="strict-origin-when-cross-origin" />` and the iframe sets `origin`, `widget_referrer`, and `referrerpolicy` to prevent YouTube Error `153` (`EMBEDDER_IDENTITY_MISSING_REFERRER`).

---

## 5. Remaining Honest Limitations
- No free, legal, anonymous API streams every copyrighted mainstream track as raw background MP3 audio.
- On YouTube embeds, individual rights holders can still disable third-party embedding (`error 101/150`) even when Data API reports `embeddable: true`.
- To enable the YouTube full-video search & playback on **production (Netlify)**, configure `VITE_YOUTUBE_API_KEY` as a GitHub Actions / Netlify build secret (never commit `.env`).
- Free YouTube Data API v3 quota defaults to `10,000` units/day (`search.list` = 100 units, batched `videos.list` = 1 unit). Session caching (`6h` TTL) prevents repeat queries from burning quota.
