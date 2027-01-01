# Provider Risk & Maintenance Assessment

> **Date:** 2027-01-01  
> Focused on a **single-user personal VibeStream installation** — balancing reliability, ToS compliance, zero/minimal cost, and low maintenance effort.

---

## 1. Risk Matrix

| Provider | Protocol Type | ToS / Policy Risk | Breakage / Maintenance | Auth / Account Risk | Operational Uptime | Privacy |
|---|---|---|---|---|---|---|
| **Apple iTunes Search API** | Official REST | **None** | Very Low | None | Very High | Clean (anonymous) |
| **Audius Public API** | Official REST | **None** | Low | None | Medium-High | Clean |
| **YouTube Data API v3** | Official REST | **None** (w/ compliance) | Very Low | Key restriction required (`HTTP referrer`) | Very High (quota-bound) | Clean |
| **YouTube IFrame Player API** | Official Embed | **None** (visible embed only) | Very Low | None | Very High (`localhost`/HTTPS) | Google embed cookies |
| **SerpApi (YouTube Search)** | Commercial SERP | Low-Moderate (review cache terms) | Low (vendor maintains parser) | Secret key (backend only) | High | Clean |
| **DataForSEO (YouTube SERP)** | Commercial SERP | Low-Moderate | Low (vendor maintains parser) | Secret creds (backend only) | High | Clean |
| **MusicBrainz / ListenBrainz** | Official Open Data | **None** | Low | Polite `User-Agent` required | Medium (`503`s seen) | Clean |
| **Deezer Public API** | Official REST | **None** | Low | None | Low for IN (`0/20` data) | Clean |
| **`ytmusicapi` / `youtubei.js`** | **Unofficial InnerTube** | **High** (violates YouTube ToS) | **High** (breaks on schema updates) | **High** if cookies used (account flags) | Fragile on cloud IPs | Session exposure if authed |
| **Python `innertube` / `ytm-api`** | **Unofficial InnerTube** | **High** | **Very High** | High if authed | Fragile | Session exposure if authed |
| **Invidious / Piped Public** | Community Proxy | **High** | **Very High** (node hopping) | Low (anonymous) | **Poor** (`429`/bot blocks) | Depends on third-party host |

---

## 2. Hard Compliance Boundaries (Never Violate)
1. **No raw audio extraction** from YouTube streams or third-party MP3 converters.
2. **No hiding the official YouTube IFrame player** or bypassing ads / DRM / `Error 101/150`.
3. **No cookie-based scraping** tied to your personal Google account (risks account lockout).
4. **No secret keys in `VITE_*` frontend variables** — commercial SERP keys belong strictly inside server/serverless functions.
5. **No raw IPv4 origins (`127.0.0.1` / `192.168.x.x`)** for YouTube embeds — always develop on `http://localhost:5173/` and deploy on HTTPS.

---

## 3. Maintenance Burden Estimate (Single User)
- **Official Stack (`iTunes + Audius + YouTube v3 + Cache`):** **~0 hrs/month** maintenance.
- **+ Netlify Function (`SerpApi` backup / Supabase cache):** **~15 min/year** (rotate key if ever leaked).
- **Self-hosted `ytmusicapi` / Invidious / Piped:** **Hours/month** chasing YouTube bot checks, IP blocks, and library patches — disproportionate pain for 1 user!
