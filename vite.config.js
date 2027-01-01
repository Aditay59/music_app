import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Standard desktop dev URL: http://localhost:5173/ (required for official YouTube music embeds;
// raw IPv4 origins like 127.0.0.1 or LAN IPs trigger YouTube UNPLAYABLE/Error 150 on licensed tracks).
// host: true keeps LAN access available for mobile UI testing while localhost handles YouTube embeds.
// Local /api/* proxies prevent iOS Safari Universal Links & strip Apple's HSTS/attachment headers!
function configureAppleProxy(proxy) {
  proxy.on('proxyReq', (proxyReq) => {
    // CRITICAL: Apple returns 301 -> musics:// if the request has an iPhone Safari User-Agent!
    proxyReq.setHeader('user-agent', 'VibeStream/1.0');
    proxyReq.removeHeader('referer');
    proxyReq.removeHeader('origin');
    proxyReq.removeHeader('sec-fetch-site');
    proxyReq.removeHeader('sec-fetch-mode');
    proxyReq.removeHeader('sec-fetch-dest');
  });
  proxy.on('proxyRes', (proxyRes) => {
    delete proxyRes.headers['content-disposition'];
    delete proxyRes.headers['strict-transport-security'];
    if (proxyRes.headers['content-type']?.includes('javascript')) {
      proxyRes.headers['content-type'] = 'application/json; charset=utf-8';
    }
  });
}

function parseDurationToSec(lenStr) {
  if (!lenStr) return 0;
  const parts = String(lenStr).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

// Local JSON mirror of Netlify Blobs ('vs-video-cache'), gitignored as .vs-dev-blobs.json.
const DEV_BLOBS_PATH = path.resolve(process.cwd(), '.vs-dev-blobs.json');
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DEFAULT_SERPAPI_LIMIT = 250;

function readDevBlobs() {
  try {
    const raw = JSON.parse(fs.readFileSync(DEV_BLOBS_PATH, 'utf8'));
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return { tracks: {}, queries: {}, usage: {} };
}

function writeDevBlobs(data) {
  try {
    fs.writeFileSync(DEV_BLOBS_PATH, JSON.stringify(data, null, 2));
  } catch {}
}

function hashValue(v) {
  return crypto.createHash('sha256').update(String(v || '').trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex');
}

function currentMonthUtc() {
  return new Date().toISOString().slice(0, 7);
}

function formatUsage(month, used, limit) {
  const safeUsed = Math.max(0, Math.floor(Number(used) || 0));
  return {
    month,
    used: safeUsed,
    limit,
    remaining: Math.max(0, limit - safeUsed),
    softWarning: safeUsed >= Math.max(1, limit - 20) && safeUsed < limit,
    exhausted: safeUsed >= limit,
  };
}

// Local dev mirror of netlify/functions/video-cache.js (Netlify Blobs shared store).
function videoCacheDevPlugin(serpLimit = DEFAULT_SERPAPI_LIMIT) {
  return {
    name: 'vs-video-cache-dev',
    configureServer(server) {
      server.middlewares.use('/api/video-cache', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        const method = String(req.method || 'GET').toUpperCase();
        const parsed = new URL(req.url || '/', 'http://localhost:5173');
        const db = readDevBlobs();

        if (method === 'GET') {
          if (parsed.searchParams.get('action') === 'usage') {
            const month = currentMonthUtc();
            const used = Number(db.usage?.[month] || 0);
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, usage: formatUsage(month, used, serpLimit) }));
            return;
          }
          const trackKey = String(parsed.searchParams.get('key') || '').trim().toLowerCase();
          if (!trackKey || trackKey.length < 2) {
            res.statusCode = 400;
            res.end(JSON.stringify({ configured: true, error: 'Missing key', hit: false, record: null }));
            return;
          }
          const rec = db.tracks?.[hashValue(trackKey)] || null;
          if (!rec || rec.availabilityStatus === 'blocked') {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, hit: false, record: null }));
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, hit: true, record: rec }));
          return;
        }

        if (method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const payload = JSON.parse(body || '{}');
              if (payload?.action === 'mark-failed') {
                const trackKey = String(payload?.trackKey || '').trim().toLowerCase();
                const failedVideoId = String(payload?.failedVideoId || '').trim();
                const h = hashValue(trackKey);
                const existing = db.tracks?.[h];
                if (!existing || existing.videoId !== failedVideoId) {
                  res.statusCode = 200;
                  res.end(JSON.stringify({ configured: true, updated: false }));
                  return;
                }
                db.tracks[h] = {
                  ...existing,
                  verificationStatus: 'failed',
                  availabilityStatus: 'blocked',
                  failureReason: String(payload?.reason || 'embed-blocked').slice(0, 64),
                  lastVerified: new Date().toISOString(),
                };
                writeDevBlobs(db);
                res.statusCode = 200;
                res.end(JSON.stringify({ configured: true, updated: true }));
                return;
              }

              const trackKey = String(payload?.trackKey || '').trim().toLowerCase().slice(0, 160);
              const videoId = String(payload?.videoId || '').trim();
              if (!trackKey || trackKey.length < 2 || !YT_VIDEO_ID_RE.test(videoId)) {
                res.statusCode = 400;
                res.end(JSON.stringify({ configured: true, saved: false, error: 'Invalid record' }));
                return;
              }
              const record = {
                trackKey,
                videoId,
                title: String(payload?.title || '').trim().slice(0, 200),
                artist: String(payload?.artist || '').trim().slice(0, 140),
                channel: String(payload?.channel || '').trim().slice(0, 140),
                duration: Math.max(0, Math.round(Number(payload?.duration) || 0)),
                provider: String(payload?.provider || 'youtube-data'),
                verificationStatus: 'verified',
                lastVerified: new Date().toISOString(),
                region: String(payload?.region || 'IN').slice(0, 8),
                availabilityStatus: payload?.availabilityStatus === 'blocked' ? 'blocked' : 'embeddable',
              };
              db.tracks[hashValue(trackKey)] = record;
              writeDevBlobs(db);
              res.statusCode = 200;
              res.end(JSON.stringify({ configured: true, saved: true, record }));
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ configured: true, saved: false, error: 'Invalid JSON' }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ configured: true, error: 'Method not allowed' }));
      });
    },
  };
}

// Local dev mirror of netlify/functions/yt-search-backup.js
// Reads SERPAPI_API_KEY strictly server-side from .env (NEVER exposed in VITE_* bundles).
function serpApiBackupPlugin(serpApiKey, serpLimit = DEFAULT_SERPAPI_LIMIT) {
  return {
    name: 'vs-serpapi-backup-dev',
    configureServer(server) {
      server.middlewares.use('/api/yt-search-backup', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (!serpApiKey) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: false, candidates: [], playlists: [] }));
          return;
        }
        try {
          const parsed = new URL(req.url || '/', 'http://localhost:5173');
          const q = String(parsed.searchParams.get('q') || '').trim();
          const refresh = parsed.searchParams.get('refresh') === '1';
          if (!q || q.length < 2) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing query parameter q', candidates: [], playlists: [] }));
            return;
          }

          const db = readDevBlobs();
          const month = currentMonthUtc();
          const qHash = hashValue(q);
          let currentUsed = Number(db.usage?.[month] || 0);

          if (!refresh && db.queries?.[qHash]) {
            const cached = db.queries[qHash];
            res.statusCode = 200;
            res.end(JSON.stringify({
              configured: true,
              cached: true,
              candidates: cached.candidates || [],
              playlists: cached.playlists || [],
              usage: formatUsage(month, currentUsed, serpLimit),
            }));
            return;
          }

          if (currentUsed >= serpLimit) {
            res.statusCode = 200;
            res.end(JSON.stringify({
              configured: true,
              cached: false,
              usageLimitReached: true,
              candidates: [],
              playlists: [],
              usage: formatUsage(month, currentUsed, serpLimit),
            }));
            return;
          }

          const url = new URL('https://serpapi.com/search.json');
          url.searchParams.set('engine', 'youtube');
          url.searchParams.set('search_query', q);
          url.searchParams.set('gl', 'in');
          url.searchParams.set('hl', 'en');
          url.searchParams.set('api_key', serpApiKey);

          const upstream = await fetch(url.toString());
          currentUsed += 1;
          db.usage[month] = currentUsed;
          writeDevBlobs(db);

          if (!upstream.ok) {
            res.statusCode = 200;
            res.end(JSON.stringify({
              configured: true,
              cached: false,
              status: upstream.status,
              candidates: [],
              playlists: [],
              usage: formatUsage(month, currentUsed, serpLimit),
            }));
            return;
          }
          const data = await upstream.json();
          const videos = Array.isArray(data?.video_results) ? data.video_results : [];
          const candidates = videos
            .map((v) => {
              let videoId = '';
              try {
                videoId = new URL(v.link).searchParams.get('v') || '';
              } catch {}
              const durationSec = parseDurationToSec(v.length);
              if (!videoId || (durationSec > 0 && durationSec < 65) || durationSec > 1200) return null;
              return {
                videoId,
                title: String(v.title || 'Untitled'),
                channelTitle: String(v.channel?.name || 'YouTube'),
                thumbnail:
                  v.thumbnail?.static ||
                  v.thumbnail?.rich ||
                  `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                durationSec,
              };
            })
            .filter(Boolean)
            .slice(0, 10);

          const playlists = (Array.isArray(data?.playlist_results) ? data.playlist_results : [])
            .map((p) => {
              const pid = p.playlist_id || (() => {
                try { return new URL(p.link).searchParams.get('list') || ''; } catch { return ''; }
              })();
              if (!pid) return null;
              return {
                playlistId: String(pid),
                title: String(p.title || ''),
                channelTitle: String(p.channel?.name || ''),
              };
            })
            .filter(Boolean)
            .slice(0, 8);

          if (candidates.length || playlists.length) {
            db.queries[qHash] = { q, candidates, playlists, cachedAt: new Date().toISOString() };
            writeDevBlobs(db);
          }

          res.statusCode = 200;
          res.end(JSON.stringify({
            configured: true,
            cached: false,
            candidates,
            playlists,
            usage: formatUsage(month, currentUsed, serpLimit),
          }));
        } catch (err) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, cached: false, error: err.message, candidates: [], playlists: [] }));
        }
      });
    },
  };
}

// Local dev mirror of netlify/functions/serper-search.js (2,500 free Google Videos searches)
function serperDevPlugin(serperApiKey) {
  return {
    name: 'vs-serper-dev',
    configureServer(server) {
      server.middlewares.use('/api/serper-search', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (!serperApiKey) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: false, candidates: [] }));
          return;
        }
        try {
          const parsed = new URL(req.url || '/', 'http://localhost:5173');
          const q = String(parsed.searchParams.get('q') || '').trim();
          if (!q || q.length < 2) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing query parameter q', candidates: [] }));
            return;
          }
          const db = readDevBlobs();
          const qHash = hashValue(`serper:${q}`);
          if (db.queries?.[qHash]) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, cached: true, candidates: db.queries[qHash].candidates || [] }));
            return;
          }
          const upstream = await fetch('https://google.serper.dev/videos', {
            method: 'POST',
            headers: { 'X-API-KEY': serperApiKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({ q: `site:youtube.com/watch ${q}`, gl: 'in', hl: 'en', num: 10 }),
          });
          if (!upstream.ok) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, status: upstream.status, candidates: [] }));
            return;
          }
          const data = await upstream.json();
          const seen = new Set();
          const candidates = (Array.isArray(data?.videos) ? data.videos : [])
            .map((v) => {
              let videoId = '';
              try {
                const u = new URL(v.link);
                videoId = u.searchParams.get('v') || (u.hostname.includes('youtu.be') ? u.pathname.slice(1) : '');
              } catch {}
              if (!videoId || !YT_VIDEO_ID_RE.test(videoId) || seen.has(videoId)) return null;
              const durationSec = parseDurationToSec(v.duration);
              if ((durationSec > 0 && durationSec < 65) || durationSec > 1200) return null;
              seen.add(videoId);
              return {
                videoId,
                title: String(v.title || 'Untitled'),
                channelTitle: String(v.channel || v.source || 'YouTube'),
                thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                durationSec,
              };
            })
            .filter(Boolean)
            .slice(0, 10);
          if (candidates.length) {
            db.queries[qHash] = { q, candidates, cachedAt: new Date().toISOString() };
            writeDevBlobs(db);
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, cached: false, candidates }));
        } catch (err) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, error: err.message, candidates: [] }));
        }
      });
    },
  };
}

// Local dev mirror of netlify/functions/tavily-search.js (1,000+/mo free, no CC)
function tavilyDevPlugin(tavilyApiKey) {
  return {
    name: 'vs-tavily-dev',
    configureServer(server) {
      server.middlewares.use('/api/tavily-search', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (!tavilyApiKey) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: false, candidates: [] }));
          return;
        }
        try {
          const parsed = new URL(req.url || '/', 'http://localhost:5173');
          const q = String(parsed.searchParams.get('q') || '').trim();
          if (!q || q.length < 2) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing query parameter q', candidates: [] }));
            return;
          }
          const db = readDevBlobs();
          const qHash = hashValue(`tavily:${q}`);
          if (db.queries?.[qHash]) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, cached: true, candidates: db.queries[qHash].candidates || [] }));
            return;
          }
          const upstream = await fetch('https://api.tavily.com/search', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tavilyApiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: `${q} official audio video`,
              search_depth: 'basic',
              include_domains: ['youtube.com'],
              max_results: 10,
            }),
          });
          if (!upstream.ok) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, status: upstream.status, candidates: [] }));
            return;
          }
          const data = await upstream.json();
          const seen = new Set();
          const candidates = (Array.isArray(data?.results) ? data.results : [])
            .map((r) => {
              let videoId = '';
              try {
                const u = new URL(r.url);
                videoId = u.searchParams.get('v') || (u.hostname.includes('youtu.be') ? u.pathname.slice(1) : '');
              } catch {}
              if (!videoId || !YT_VIDEO_ID_RE.test(videoId) || seen.has(videoId)) return null;
              seen.add(videoId);
              return {
                videoId,
                title: String(r.title || 'Untitled').replace(/\s*-\s*YouTube$/i, '').trim(),
                channelTitle: 'YouTube',
                thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                durationSec: 0,
              };
            })
            .filter(Boolean)
            .slice(0, 10);
          if (candidates.length) {
            db.queries[qHash] = { q, candidates, cachedAt: new Date().toISOString() };
            writeDevBlobs(db);
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, cached: false, candidates }));
        } catch (err) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, error: err.message, candidates: [] }));
        }
      });
    },
  };
}

// Local dev mirror of netlify/functions/brave-search.js ($5/mo credit = 1,000 free video searches/mo)
function braveDevPlugin(braveApiKey) {
  return {
    name: 'vs-brave-dev',
    configureServer(server) {
      server.middlewares.use('/api/brave-search', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (!braveApiKey) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: false, candidates: [] }));
          return;
        }
        try {
          const parsed = new URL(req.url || '/', 'http://localhost:5173');
          const q = String(parsed.searchParams.get('q') || '').trim();
          if (!q || q.length < 2) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing query parameter q', candidates: [] }));
            return;
          }
          const db = readDevBlobs();
          const qHash = hashValue(`brave:${q}`);
          if (db.queries?.[qHash]) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, cached: true, candidates: db.queries[qHash].candidates || [] }));
            return;
          }
          const url = new URL('https://api.search.brave.com/res/v1/videos/search');
          url.searchParams.set('q', `site:youtube.com/watch ${q}`);
          url.searchParams.set('count', '10');
          url.searchParams.set('country', 'IN');
          const upstream = await fetch(url.toString(), {
            headers: { 'X-Subscription-Token': braveApiKey, Accept: 'application/json' },
          });
          if (!upstream.ok) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, status: upstream.status, candidates: [] }));
            return;
          }
          const data = await upstream.json();
          const seen = new Set();
          const candidates = (Array.isArray(data?.results) ? data.results : [])
            .map((r) => {
              let videoId = '';
              try {
                const u = new URL(r.url);
                videoId = u.searchParams.get('v') || (u.hostname.includes('youtu.be') ? u.pathname.slice(1) : '');
              } catch {}
              if (!videoId || !YT_VIDEO_ID_RE.test(videoId) || seen.has(videoId)) return null;
              const durationSec = parseDurationToSec(r.video?.duration);
              if ((durationSec > 0 && durationSec < 65) || durationSec > 1200) return null;
              seen.add(videoId);
              return {
                videoId,
                title: String(r.title || 'Untitled'),
                channelTitle: String(r.video?.creator || r.video?.publisher || 'YouTube'),
                thumbnail: r.thumbnail?.original || r.thumbnail?.src || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                durationSec,
              };
            })
            .filter(Boolean)
            .slice(0, 10);
          if (candidates.length) {
            db.queries[qHash] = { q, candidates, cachedAt: new Date().toISOString() };
            writeDevBlobs(db);
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, cached: false, candidates }));
        } catch (err) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, error: err.message, candidates: [] }));
        }
      });
    },
  };
}

// Local dev mirror of netlify/functions/dataforseo-search.js
// Reads DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD strictly server-side from .env.
function dataForSeoDevPlugin(login, password) {
  return {
    name: 'vs-dataforseo-dev',
    configureServer(server) {
      server.middlewares.use('/api/dataforseo-search', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (!login || !password) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: false, candidates: [] }));
          return;
        }
        try {
          const parsed = new URL(req.url || '/', 'http://localhost:5173');
          const q = String(parsed.searchParams.get('q') || '').trim();
          if (!q || q.length < 2) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing query parameter q', candidates: [] }));
            return;
          }
          const auth = Buffer.from(`${login}:${password}`).toString('base64');
          const upstream = await fetch('https://api.dataforseo.com/v3/serp/youtube/organic/live/advanced', {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify([{ keyword: q, location_name: 'India', language_name: 'English', depth: 10 }]),
          });
          if (!upstream.ok) {
            res.statusCode = 200;
            res.end(JSON.stringify({ configured: true, status: upstream.status, candidates: [] }));
            return;
          }
          const data = await upstream.json();
          const items = data?.tasks?.[0]?.result?.[0]?.items || [];
          const candidates = items
            .filter((it) => it?.type === 'youtube_video' && it?.video_id)
            .map((it) => {
              const durationSec = Number(it.duration_time_seconds) || parseDurationToSec(it.duration_time);
              if ((durationSec > 0 && durationSec < 65) || durationSec > 1200) return null;
              return {
                videoId: String(it.video_id),
                title: String(it.title || 'Untitled'),
                channelTitle: String(it.channel_name || 'YouTube'),
                thumbnail: it.thumbnail_url || `https://i.ytimg.com/vi/${it.video_id}/hqdefault.jpg`,
                durationSec,
              };
            })
            .filter(Boolean)
            .slice(0, 10);

          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, candidates }));
        } catch (err) {
          res.statusCode = 200;
          res.end(JSON.stringify({ configured: true, error: err.message, candidates: [] }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const serpApiKey = env.SERPAPI_API_KEY || process.env.SERPAPI_API_KEY || '';
  const serpLimitRaw = Number(env.SERPAPI_MONTHLY_LIMIT || process.env.SERPAPI_MONTHLY_LIMIT);
  const serpLimit = Number.isFinite(serpLimitRaw) && serpLimitRaw > 0 ? Math.floor(serpLimitRaw) : DEFAULT_SERPAPI_LIMIT;
  const serperApiKey = env.SERPER_API_KEY || process.env.SERPER_API_KEY || '';
  const tavilyApiKey = env.TAVILY_API_KEY || process.env.TAVILY_API_KEY || '';
  const braveApiKey = env.BRAVE_SEARCH_API_KEY || process.env.BRAVE_SEARCH_API_KEY || '';
  const dfsLogin = env.DATAFORSEO_LOGIN || process.env.DATAFORSEO_LOGIN || '';
  const dfsPassword = env.DATAFORSEO_PASSWORD || process.env.DATAFORSEO_PASSWORD || '';

  return {
    plugins: [
      react(),
      videoCacheDevPlugin(serpLimit),
      serperDevPlugin(serperApiKey),
      serpApiBackupPlugin(serpApiKey, serpLimit),
      tavilyDevPlugin(tavilyApiKey),
      braveDevPlugin(braveApiKey),
      dataForSeoDevPlugin(dfsLogin, dfsPassword),
    ],
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/itunes': {
          target: 'https://itunes.apple.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/itunes/, ''),
          configure: configureAppleProxy,
        },
        '/api/lrclib': {
          target: 'https://lrclib.net',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/lrclib/, ''),
          configure: configureAppleProxy,
        },
      },
    },
  };
})
