# Frontend-Only vs. Local Companion Service Architecture

> **Context:** Single primary user, React + Vite (`http://localhost:5173/` + optional Netlify static deploy).

---

## 1. Option A — Stay Pure Frontend-Only *(Current VibeStream — Recommended Baseline)*

```text
Browser (React + Vite)
  ├── Apple iTunes Search API (via Vite/Netlify UA proxy)  → $0, unlimited metadata
  ├── Audius Public API                                    → $0, strict native audio + EQ
  ├── localStorage 30d Cache (songs + 1-call album maps)   → $0, 0 quota on replays
  ├── Official YouTube Data API v3
  │     ├── playlistItems.list (1 gen. unit / 50 songs)    → $0, 0 search_list quota
  │     └── search.list (1 call / album or uncached song)  → $0, 100/day default cap
  └── Official YouTube IFrame Player (visible embed)       → $0, unlimited playback
```

- **Pros:** Zero servers to run or keep alive, works identically on Mac, iPhone Safari, and Netlify HTTPS, `$0/mo`, zero maintenance.
- **Cons:** Each device keeps its own `localStorage` cache (no cross-device sync); capped at `100` fresh YouTube `search_list` calls/day until Google approves a quota increase.
- **Best for:** 95% of single-user daily listening — especially once **1-call album resolution** and **30-day caching** are warm.

---

## 2. Option B — Frontend + Serverless Overflow Proxy *(Netlify Function, `$0/mo`)*

```text
Browser → Netlify Function (/api/yt-search-backup) → SerpApi (250 free/mo)
                                                   → (optional) Shared cache (Supabase free)
```

- **Pros:** Hides secret API keys (`SerpApi` / `Supabase` service key), keeps the app usable on Netlify + iPhone with **zero local process running**, adds **250 free searches/mo** on top of YouTube's `100/day`, and shares matched `videoId`s between your laptop & phone!
- **Cons:** ~15 minutes one-time setup + env vars in Netlify/GitHub.
- **Best for:** Eliminating `429` permanently while keeping your iPhone PWA working anywhere.

---

## 3. Option C — Frontend + Local Companion Service (`localhost` Node/Python Daemon)

- **Pros:** Could run secret-key clients or local tooling from home Wi-Fi.
- **Cons:** **Breaks when your laptop is closed** (useless on iPhone away from home!), requires manual daemon startup, adds CORS/port/firewall setup, and **remember YouTube blocks music embeds on raw LAN IPs (`192.168.x.x`) anyway**.
- **Verdict:** **Overkill and worse mobile UX** compared to Option A or Option B.

---

## 4. Comparison Table

| Dimension | Option A: Frontend-Only | Option B: + Netlify Function / Free DB | Option C: Local Companion Service |
|---|---|---|---|
| **Monthly Cost** | **`$0`** | **`$0`** (free tiers) | `$0` (power/uptime) |
| **Works on iPhone Anywhere?** | **Yes** | **Yes** | **No** (laptop must stay on) |
| **Setup & Maintenance** | **Minimal (done)** | Low (1 serverless file) | High |
| **Effective Daily Searches** | `100/day` + 30d cache + `1`/album | **`100/day` + `250/mo` + shared cache** | Same unless unofficial |
| **ToS Compliance** | **Clean** | **Clean** | Depends on library |
