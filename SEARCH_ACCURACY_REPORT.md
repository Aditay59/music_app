# Search Accuracy Report — VibeStream

> **Source of Truth:** Live 20-track benchmark (`benchmark_20.json`, 10 international + 10 Indian/Desi tracks).

## Key Findings
- **Apple iTunes Search API** (`limit=6`):
  - Returned metadata + 30s preview URLs for **20 / 20** queries.
  - **15 / 20** matched the exact original studio recording as the top hit.
  - **5 / 20** returned variant/cover/mismatched hits:
    - `Blinding Lights` → `Blinding Lights (Remix)` (216s)
    - `Kesariya` → `Kesariya (Lofi Flip)` (240s)
    - `Apna Bana Le` → `Vocals Only` (241s)
    - `Chaiyya Chaiyya` → `DJ Rajh Kapour` cover (267s)
    - `Hood Talk` → `HOOD 06` (not on iTunes catalog)
- **Optimizations Applied:**
  - Shared `dedupeTracks()` / `trackFingerprint()` in `src/services/songMatcher.js` strips release noise (`(feat. ...)`, `(From ...)`, `[Explicit]`) while preserving distinct remixes/acoustic versions.
  - `hasCatalogTitleMatch()` in `src/services/songMatcher.js` detects when iTunes/Audius returns only loosely related wrong tracks (e.g. `HOOD 06` for `hood talk`) and automatically triggers YouTube search in `src/screens/Search.jsx`.
  - Freefy-style filter tabs (`All | Songs | Albums | Audius | YouTube`) keep the clean studio catalog on top and avoid raw video clutter.
