# YouTube Playback Report — VibeStream

> **Source of Truth:** Live 20-track benchmark against YouTube Data API v3 (`search.list` + batched `videos.list`) + embed HTML check with `Referer: https://simplemusic-app.netlify.app/`.

## Benchmark Results
- **Candidate Availability:** **20 / 20** queries returned embeddable candidates.
- **Embed Header Check (with `Referer`):** **20 / 20** returned no `PLAYABILITY_ERROR_CODE_*` errors.
- **Without `Referer`:** Returns **`PLAYABILITY_ERROR_CODE_EMBEDDER_IDENTITY_MISSING_REFERRER` (`Error 153`)** even on `embeddable: true` official videos such as `D72IGt5CYl4` (`YUNG DSA - HOOD TALK`, 27.9M views).

## Real Failure Points Fixed
1. **Iframe `referrerpolicy` race condition (`Error 153`):**
   - Previously, `new YT.Player(mountEl)` fired the initial embed request *before* `setAttribute('referrerpolicy', ...)` ran.
   - **Fix:** `YouTubeFallbackModal.jsx` now creates the `<iframe>` manually with `referrerpolicy="strict-origin-when-cross-origin"`, `allow="autoplay; encrypted-media; picture-in-picture; fullscreen"`, `origin`, and `widget_referrer` **before** appending to the DOM.
2. **Endless auto-skipping into unrelated songs:**
   - **Fix:** Hard-filtered Shorts (`< 65s`, `#shorts`, `ytshorts`), ringtones, reactions, karaoke, tutorials, `20m+` mixes, `status.embeddable === false`, region-blocked (`IN`), **and** required core title token overlap in `youtubeApi.js` (cache `vs_yt_candidates_v5`).
   - **Fix:** Capped auto-skips at `MAX_AUTO_SKIPS = 2` and limited auto-skip to hard codes (`100`, `101`, `150`, `153`) — never skipping on transient `2` / `5` hiccups.
3. **Inline player docking & full VibeStream sync:**
   - Single persistent `<YouTubeFallbackModal />` iframe glides seamlessly into the **Full Player album-cover slot** (desktop & mobile) with no popup interference, and shrinks to a minimal corner video chip (`212×119` desktop, `156×88` mobile) when minimized — **never reloading or interrupting playback**.
   - Synced bidirectionally with `PlayerContext.jsx` (`play`, `pause`, `seekTo`, `volume/mute`, `250ms` time polling, `WavyTimeline`, MiniPlayer, lyrics).
4. **Honest browser caveat:** Actual iframe playback still depends on the individual browser, origin, and YouTube's runtime rights-holder rules (`101/150`). `YouTube` iframe audio cannot pass through Web Audio's 5-band EQ.
