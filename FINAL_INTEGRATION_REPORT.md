# Final Integration Report — VibeStream Music APIs

## Active Pipeline
1. **Metadata Search (`src/services/itunesApi.js`, `src/services/audiusApi.js`, `src/services/songMatcher.js`):**
   - iTunes Search API remains the primary mainstream metadata source (600×600 artwork, albums, duration, 30s previews).
   - Shared `dedupeTracks()` eliminates duplicate single/album/explicit releases across Search and Library.
   - `hasCatalogTitleMatch()` detects when catalog search misses the actual title (e.g. `HOOD 06` for `hood talk`) and automatically triggers YouTube search.
2. **Centralized Playback Resolver (`src/services/playbackResolver.js`):**
   - **Priority 1:** Strict Audius full-length match (`findStrictAudiusMatch` + `HTTP 206` seekable mirror).
   - **Priority 2:** Official YouTube Data API v3 + visible IFrame Player (ranked official labels, Shorts/noise filtered, core title-token enforced, `status.embeddable` + region checked, `MAX_AUTO_SKIPS = 2`).
   - **Priority 3:** iTunes 30-second preview (honestly labeled `30s Preview`).
   - **Priority 4:** Unavailable state with error reason & fallback options.
3. **Inline Synchronized Player (`src/components/YouTubeFallbackModal.jsx`, `src/styles/ytfallback.css`, `src/context/PlayerContext.jsx`):**
   - Single persistent iframe sits **inline in place of the album cover** when Full Player is open (desktop & mobile — zero popup interference) and docks into a sleek minimal corner chip when minimized.
   - Manual `<iframe>` creation ensures `referrerpolicy="strict-origin-when-cross-origin"` is sent on the initial request (fixes YouTube `Error 153` race).
   - Bidirectional sync with `PlayerContext` drives MiniPlayer, Full Player, `WavyTimeline`, play/pause, seek, volume/mute, and lyrics.
   - Zero dual playback: opening YouTube pauses `<audio>`; playing `<audio>` closes YouTube; YouTube `ENDED` advances the queue.
4. **Build & Verification:**
   - Production build verified with `npm run build` (`vite build`).
   - Remember to configure `VITE_YOUTUBE_API_KEY` in GitHub Actions / Netlify secrets for production deployment (never commit `.env`).
   - Note: Real-device browser verification of individual YouTube videos (`101/150` rights-holder rules) should be checked in Chrome/Safari directly on `http://127.0.0.1:5173/` and `https://simplemusic-app.netlify.app/`.
