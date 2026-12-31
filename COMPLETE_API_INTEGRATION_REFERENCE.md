# Complete API Integration Reference — VibeStream

All endpoints below are **verified, official, documented APIs** currently used or evaluated in VibeStream. No private credentials or undocumented third-party APIs are included.

---

## 1. Apple iTunes Search API (Active — Metadata & 30s Previews)
- **Official Docs:** https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/
- **Base URL:** `https://itunes.apple.com` (proxied locally via Vite `/api/itunes/*` and in production via `netlify/functions/itunes.js`)
- **Auth:** None (public, zero key)
- **Verified Endpoints:**
  - `GET /search?term={query}&media=music&entity=song&limit={n}` — Song search + 600×600 artwork + 30s M4A `previewUrl`
  - `GET /search?term={query}&media=music&entity=album&limit={n}` — Album search
  - `GET /lookup?id={collectionId}&entity=song` — Full album tracklist
  - `GET /search?term={genre}&media=music&entity=song&attribute=genreTerm&limit={n}` — Genre/mood songs
- **Required Header (Proxy):** `User-Agent: VibeStream/1.0` (prevents Apple's Akamai `301 -> musics://` redirect on iPhone Safari)
- **Playback Capability:** **`preview` only** (~30-second M4A clip). Never full-length.

---

## 2. Audius Public API (Active — Priority #1 Full-Length Audio)
- **Official Docs:** https://docs.audius.co/api/
- **Base URL:** `https://api.audius.co`
- **Auth:** None (`app_name=VibeStream` query param)
- **Verified Endpoints:**
  - `GET /v1/tracks/search?query={q}&app_name=VibeStream&limit={n}` — Search streamable full-length tracks
  - `GET /v1/tracks/trending?app_name=VibeStream&limit={n}&genre={genre}` — Trending full tracks
  - `GET /v1/tracks/{track_id}?app_name=VibeStream` — Returns `stream.url` + `stream.mirrors[]`
  - `GET /v1/tracks/{track_id}/stream?app_name=VibeStream` — Audio stream redirect
- **Seekability Note:** `resolveSeekableAudiusStream()` probes `stream.url` and `stream.mirrors` with `Range: bytes=0-0` to pick an `HTTP 206` mirror supporting byte-range seeking.
- **CORS:** Verified `access-control-allow-origin: *` (works with VibeStream's 5-band Web Audio EQ).
- **Playback Capability:** **`full-audio`** (limited mostly to indie/electronic/remixes and user uploads).

---

## 3. YouTube Data API v3 + Official IFrame Player API (Active — Priority #2 Full-Length Embed)
- **Official Data API Docs:** https://developers.google.com/youtube/v3/docs/search/list
- **Official IFrame Player Docs:** https://developers.google.com/youtube/iframe_api_reference
- **Base URL:** `https://www.googleapis.com/youtube/v3`
- **IFrame Script:** `https://www.youtube.com/iframe_api`
- **Auth:** Public frontend API key via `VITE_YOUTUBE_API_KEY` (set in `.env` locally and GitHub/Netlify build secrets for prod — **never commit `.env`**). Restrict the key to HTTP referrers in Google Cloud Console!
- **Verified Endpoints:**
  - `GET /search?part=snippet&type=video&videoEmbeddable=true&maxResults={n}&q={q}&key={key}` *(100 quota units)*
  - `GET /videos?part=statistics,contentDetails,status&id={commaIds}&key={key}` *(1 quota unit batched)*
- **Quota:** Default `10,000` units/day (~100 uncached searches/day). VibeStream caches results in `sessionStorage` (`vs_yt_candidates_v4`, `6h` TTL).
- **Required Embed Compliance:**
  - Player stays **visible** (`≥ 200×200px`, no hidden audio-only extraction).
  - `<meta name="referrer" content="strict-origin-when-cross-origin" />` in `index.html` + `origin`, `widget_referrer`, and `referrerpolicy="strict-origin-when-cross-origin"` on the iframe (prevents Error `153`).
- **Live Player Sync:** `YouTubeFallbackModal.jsx` registers `{ play, pause, seekTo, setVolume, mute, unMute }` into `PlayerContext.jsx` and polls `getCurrentTime()`/`getDuration()` every `250ms` while playing so the MiniPlayer, Full Player, album art, `WavyTimeline`, and lyrics stay synchronized.
- **Playback Capability:** **`full-embed`** (Web Audio EQ cannot process cross-origin iframe audio).

---

## 4. Spotify Web API (Optional — PKCE Login)
- **Official Docs:** https://developer.spotify.com/documentation/web-api
- **Env Vars:** `VITE_SPOTIFY_CLIENT_ID`, `VITE_SPOTIFY_REDIRECT_URI`
- **Restriction:** Full in-browser playback requires the Spotify Web Playback SDK **and** a paid **Spotify Premium** account per listener.

---

## 5. Apple MusicKit JS (Evaluated — Not Enabled)
- **Official Docs:** https://developer.apple.com/musickit/
- **Restriction:** Full-length playback requires an Apple Developer account (`$99/yr`) to sign JWT developer tokens (must be generated server-side, never in `VITE_` vars) **plus** an active Apple Music subscription per listener. Anonymous visitors only receive 30s previews (already covered by iTunes Search API).

---

## 6. Freefy API Check (`https://freefy.app/api-docs`)
- **Result:** Returned **`HTTP/2 520`** (Cloudflare origin error — not publicly reachable as an open developer API).
- **Decision:** **Not integrated.** VibeStream uses Freefy only as a UX/architecture reference (clean catalog search first, multi-source playback resolution, synced player timeline/artwork) while relying strictly on official, documented APIs.

---

## 7. Environment Variable Checklist
| Variable | Required? | Where Used | Security |
| --- | --- | --- | --- |
| `VITE_YOUTUBE_API_KEY` | For YouTube search & full embed | `src/services/youtubeApi.js` | Restrict by HTTP referrer in Google Cloud Console; never commit `.env` |
| `VITE_SPOTIFY_CLIENT_ID` | Optional (Spotify login mode) | `src/Spotify/Spotify.js` | Public PKCE client ID |
| `VITE_SPOTIFY_REDIRECT_URI` | Optional (Spotify login mode) | `src/Spotify/Spotify.js` | Match Spotify Dashboard allowlist |
