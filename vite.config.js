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

// Local JSON mirror of Netlify Blobs ('vs-video-cache'), gitignored as .vs-dev-blobs.json.
const DEV_BLOBS_PATH = path.resolve(process.cwd(), '.vs-dev-blobs.json');
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function readDevBlobs() {
  try {
    const raw = JSON.parse(fs.readFileSync(DEV_BLOBS_PATH, 'utf8'));
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return { tracks: {} };
}

function writeDevBlobs(data) {
  try {
    fs.writeFileSync(DEV_BLOBS_PATH, JSON.stringify(data, null, 2));
  } catch {}
}

function hashValue(v) {
  return crypto.createHash('sha256').update(String(v || '').trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex');
}

// Local dev mirror of netlify/functions/video-cache.js (Netlify Blobs shared store).
function videoCacheDevPlugin() {
  return {
    name: 'vs-video-cache-dev',
    configureServer(server) {
      server.middlewares.use('/api/video-cache', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        const method = String(req.method || 'GET').toUpperCase();
        const parsed = new URL(req.url || '/', 'http://localhost:5173');
        const db = readDevBlobs();

        if (method === 'GET') {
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const tuneboxOrigin = env.TUNEBOX_API_ORIGIN || 'http://localhost:3000';
  const tunebox = (rewrite) => ({ target: tuneboxOrigin, changeOrigin: true, rewrite });

  return {
    plugins: [react(), videoCacheDevPlugin()],
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/tunebox': tunebox((path) => path.replace('/api/tunebox', '/api/v1/vibestream')),
        '/api/yt-search-backup': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/serper-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/tavily-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/brave-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
        '/api/dataforseo-search': tunebox((path) => path.replace('/api/', '/api/v1/vibestream/backup/')),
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
