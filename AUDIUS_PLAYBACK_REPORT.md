# Audius Playback Report — VibeStream

> **Source of Truth:** Live 20-track benchmark against `https://api.audius.co/v1/tracks/search` (`app_name=VibeStream`).

## Strict Match Summary
- **Strict Identity Matches:** **4 / 20** (`Flowers`, `Tum Hi Ho`, `Brown Munde`, `Excuses`).
  - All 4 matched title + artist + duration within `±4s`.
  - **Important honesty note:** All 4 were **user re-uploads** (`Supermercado Amorim`, `Arshadjal`, `blackrock`, `Sahil`), not official artist/label accounts.
- **Correctly Rejected:** **16 / 20** — either missing from Audius or only present as remixes, dancehall refixes, Japanese covers, mashups, 92s clips, or DJ edits.

## Reliability Optimizations
- `findStrictAudiusMatch()` in `src/services/songMatcher.js` rejects remixes, slowed/reverb, 8D, covers, karaoke, edits, live recordings, clips `< 65s`, and duration mismatches `> 10s`.
- `resolveSeekableAudiusStream()` in `src/services/audiusApi.js` probes `stream.url` + `stream.mirrors[]` with `Range: bytes=0-0` to pick a verified `HTTP 206` seekable mirror.
- CORS verified: `access-control-allow-origin: *` (compatible with VibeStream's 5-band Web Audio EQ).
- Swapping an iTunes track to a matched Audius stream inside `playFullWithPriority()` updates the active queue slot **in-place**, preserving `Next` / `Prev` queue navigation.
