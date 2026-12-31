# MusicBrainz Integration Research

> **Official docs:** https://musicbrainz.org/doc/MusicBrainz_API  
> **Endpoint tested:** `GET https://musicbrainz.org/ws/2/recording/?query=...&limit=2&fmt=json` (with required `User-Agent` header).

## Live Test Results (2027-01-01)
| Query | Result | Quality Assessment |
| --- | --- | --- |
| `Starboy — The Weeknd` | `196f19ab-9c4d-49c7-ac59-9cc70de66845` | Returned **`Live at SoFi Stadium` (2023, 245s)** instead of the 2016 studio album (230s) |
| `Tum Hi Ho — Arijit Singh` | **`NONE`** | Missed Bollywood film credit (often stored under composer Mithoon) |
| `Hood Talk — Yung DSA` | **`NONE`** | Not indexed |

## Technical Constraints
- Strict **`1 req/sec`** global rate limit on anonymous calls.
- Requires a custom `User-Agent` header — browsers block setting `User-Agent` directly in `fetch()`, so runtime calls would require a backend proxy.

## Decision
**Do NOT integrate MusicBrainz into VibeStream's live browser search path.**  
Apple's iTunes Search API already achieves `20 / 20` fast metadata retrieval across mainstream international & Bollywood hits with zero rate-limit bottlenecks. MusicBrainz remains suitable only for optional future server-side/offline canonical MBID enrichment.
