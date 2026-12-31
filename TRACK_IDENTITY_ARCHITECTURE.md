# Track Identity Architecture — VibeStream

Implemented in `src/services/songMatcher.js` via `createTrackIdentity(track)`:

```json
{
  "id": "it_1440871397",
  "title": "Starboy (feat. Daft Punk)",
  "artist": "The Weeknd",
  "album": "Starboy",
  "releaseYear": 2016,
  "durationMs": 230453,
  "artworkUrl": "https://.../600x600bb.jpg",
  "recordingId": null,
  "providerIds": {
    "itunes": "1440871397",
    "audius": null,
    "youtube": null,
    "spotify": null
  },
  "playbackAvailability": "preview"
}
```

## Design Rules
- **Separates metadata identity from playback source:** Original provider IDs (`itunes`, `audius`, `youtube`, `spotify`) are preserved cleanly inside `providerIds`.
- **Canonical `recordingId` slot:** Defaults to `null` until an authorized canonical ID (e.g. ISRC/MBID) is available — never fabricated.
- **Explicit `playbackAvailability`:** One of `'full-audio'`, `'full-embed'`, `'preview'`, or `'unavailable'`.
- **Matching usage:** `title`, `artist`, `album`, and `durationMs` feed both `findStrictAudiusMatch()` and `searchYouTubeCandidates()` (`titleHint`, `artistHint`, `albumHint`, `durationMsHint`).
