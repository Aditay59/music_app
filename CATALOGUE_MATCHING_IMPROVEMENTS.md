# Catalogue Matching Improvements — Summary

## Verified Improvements Applied
1. **Unified Track Identity (`src/services/songMatcher.js`):** Added `createTrackIdentity()` preserving `title`, `artist`, `album`, `releaseYear`, `durationMs`, `artworkUrl`, optional `recordingId`, `providerIds`, and `playbackAvailability`.
2. **Album-aware YouTube ranking (`src/services/youtubeApi.js`, `src/services/playbackResolver.js`, `src/components/YouTubeFallbackModal.jsx`):** Passes `albumHint` so official album uploads / `- Topic` tracks whose title or description matches the studio album receive a `+8` boost (ignoring generic placeholders like `'Single'`, `'Audius'`, `'YouTube'`, `'Local'`).
3. **Authority-first V2 ranker + Topic fallback:** Official artist / `- Topic` / `VEVO` / major labels rank first; `Try Topic audio` queries official YouTube Data API v3 `"<title> <artist> Topic"`; Shorts, fan lyric channels, and variants (`hardtekk`, `remix`, `acoustic`, `live`, `medley`) are filtered or penalized.
4. **iTunes original-first sorting (`src/services/itunesApi.js`):** `limit >= 20` avoids picking `Remix`, `Lofi Flip`, or `Vocals Only` ahead of studio originals.
5. **Raw-IP guard & inline persistent player (`src/components/YouTubeFallbackModal.jsx`):** Pre-sets `referrerpolicy="strict-origin-when-cross-origin"` before DOM insertion, docks seamlessly inside the Full Player album-cover slot, shrinks cleanly when minimized, syncs bidirectionally with `PlayerContext`, and warns immediately on raw IP hosts (`127.0.0.1` / `192.168.x.x`).

## Verified Non-Integrations
- **Undocumented YouTube Music `youtubei` endpoints:** Not used.
- **MusicBrainz live browser calls:** Evaluated live (`1 / 3` hit — returned live album for `Starboy`, missed `Tum Hi Ho` & `Hood Talk`, plus `1 req/sec` & `User-Agent` constraints); skipped for runtime search.
- **Freefy internal API:** Returns `HTTP/2 520` publicly; not used.
