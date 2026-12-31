# YouTube Music Catalogue Research

## 1. Publicly Observable Catalogue Structure
Observed from `https://listenfree.in/album/yt-MPREb_QBCoeKjJUei` and `https://music.youtube.com/browse/MPREb_QBCoeKjJUei` (`HTTP/2 200`):
- **Album browse identifiers:** `MPREb_...` identifies a YouTube Music album release page (`music.youtube.com/browse/MPREb_...`).
- **Route prefix:** `yt-` in ListenFree URLs is an internal namespace marking a YouTube Music resource.
- **Official Topic releases:** Auto-generated `<Artist> - Topic` channels hold official studio album tracks with exact durations and clean album metadata in descriptions.
- **Officially supported vs. undocumented:**
  - **Officially supported:** YouTube Data API v3 (`search.list`, `videos.list`, `playlists.list`, `playlistItems.list`) + YouTube IFrame Player API.
  - **Undocumented / NOT used:** Internal `music.youtube.com/youtubei/v1/*` endpoints. Google does not offer a public official REST API for YouTube Music catalogue browsing, so VibeStream strictly uses official YouTube Data API v3 endpoints only.

## 2. Important Caveats
- Not every YouTube Music catalogue item has an embeddable video on third-party sites (`Error 101/150` controlled by rights holders).
- YouTube blocks licensed music embeds on **raw IPv4 origins** (`http://127.0.0.1:5173/`, `http://192.168.1.5:5173/`) while allowing **`http://localhost:5173/`** and **`https://simplemusic-app.netlify.app/`** (verified live across `D72IGt5CYl4`, `plnfIj7dkJE`, `BjL7AuPsmEk`, `fHI8X4OXluQ`).
