# YouTube Matching Accuracy Report — V2

> **Date:** 2026-12-31  
> **Cache key:** `vs_yt_candidates_v6`

## What Changed in V2 (`src/services/youtubeApi.js` & `src/services/itunesApi.js`)
1. **iTunes original-recording preference (`limit >= 20`):**
   - Previously `limit=6` returned variants for 3 major hits:
     - `Blinding Lights` → `Blinding Lights (Remix)` (216s) → **FIXED:** `Blinding Lights` (**200s**)
     - `Kesariya` → `Kesariya (Lofi Flip)` (240s) → **FIXED:** `Kesariya` (**268s**)
     - `Apna Bana Le` → `Vocals Only` (241s) → **FIXED:** `Apna Bana Le` (**262s**)
2. **Authority-first YouTube ranking (stopped treating raw views as authenticity):**
   - Capped view-count tie-breaker at **`+10`** (down from `+24`).
   - Exact artist channel / artist `- Topic` / artist `VEVO`: **`+34`** (or `+26` when artist is inside a Topic/VEVO channel).
   - Verified major labels (`T-Series`, `Sony Music India`, `YRF`, `Zee Music Company`, `Tips Official`, `Saregama Music`, `Coke Studio`, `Speed Records`, `Universal`, `Warner`, `Atlantic`, `Republic`, `Columbia`, `Interscope`, `Mass Appeal`, `Def Jam`, `Run Up Records`): **`+24`**.
   - Fan lyric channels (`7clouds`, `Lyrics By GS`, `zaini lyrics`, etc.): **`-14`** penalty.
   - Variant penalty raised to **`-42`** and expanded with `hardtekk`, `hardstyle`, `phonk`, `bass boosted`, `chopped`, `acoustic`, `live`, `meets berklee`, `medley`.
   - Removed blanket `+14` bonus for unknown unrelated `- Topic` channels (fixed `Shape of You` picking `GoldZoro - Topic | Shape of You Hardtekk`!).
   - Fixed `Believer` (`7clouds` → **`Imagine Dragons - Topic`**), `Kesariya` (`7clouds` → **`Sony Music India`**), `Apna Bana Le` (`Lyrics By GS` → **`Zee Music Company`**), `Chaiyya Chaiyya` (`Berklee` → **`Sukhwinder Singh - Topic`, 407s film master**), `Lover` (`Official MV` → **`Diljit Dosanjh Official Audio`, 190s exact**).

## Before vs After Highlights (API Ranking)
| Track | V1 Top Match | V2 Top Match |
| --- | --- | --- |
| **Believer** | `7clouds` (lyric upload) | **`Imagine Dragons - Topic`** (205s) |
| **Kesariya** | `7clouds` (lyric upload) | **`Sony Music India`** (262s) |
| **Apna Bana Le** | `Lyrics By GS` (lyric upload) | **`Zee Music Company`** — Full Audio (273s) |
| **Chaiyya Chaiyya** | `Berklee College of Music` (210s) | **`Sukhwinder Singh - Topic`** (407s original) |
| **Lover** | `Diljit Dosanjh` MV (188s) | **`Diljit Dosanjh` Official Audio** (190s exact) |
| **One More Time** | `Daft Punk - Topic` (321s) | **`Daft Punk` Official Audio** (321s) |
| **Hood Talk** | `YUNG DSA` (185s, 27.9M views) | **`YUNG DSA`** Official Lyric Video (185s, score 83.2) |
