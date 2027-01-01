// Optional serverless overflow backup for YouTube search.list 429 quota limits.
// Uses SerpApi (250 free searches/month, no credit card required) + Netlify Blobs shared cache:
//   - Query results are cached globally in Netlify Blobs (query/<sha256>) so any repeat search
//     from any user/device costs 0 SerpApi credits forever.
//   - Monthly SerpApi usage is tracked globally in Netlify Blobs (usage/serpapi/YYYY-MM).
// Set SERPAPI_API_KEY in Netlify Site Settings -> Environment Variables (never VITE_*).

import crypto from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';

const STORE_NAME = 'vs-video-cache';
const DEFAULT_MONTHLY_LIMIT = 250;

function parseDurationToSec(lenStr) {
  if (!lenStr) return 0;
  const parts = String(lenStr).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function extractVideoId(link) {
  if (!link) return '';
  try {
    const u = new URL(link);
    return u.searchParams.get('v') || '';
  } catch {
    return '';
  }
}

function currentMonthUtc() {
  return new Date().toISOString().slice(0, 7);
}

function getMonthlyLimit() {
  const raw = Number(process.env.SERPAPI_MONTHLY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_MONTHLY_LIMIT;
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

function openBlobStore(event) {
  try {
    connectLambda(event);
    return getStore(STORE_NAME);
  } catch {
    return null;
  }
}

function hashQuery(q) {
  const norm = String(q || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `query/${crypto.createHash('sha256').update(norm).digest('hex')}`;
}

export async function handler(event) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=86400',
  };

  const apiKey = process.env.SERPAPI_API_KEY || '';
  if (!apiKey) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ configured: false, candidates: [], playlists: [] }),
    };
  }

  const q = String(event.queryStringParameters?.q || '').trim();
  const refresh = String(event.queryStringParameters?.refresh || '') === '1';
  if (!q || q.length < 2) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ error: 'Missing query parameter q', candidates: [], playlists: [] }),
    };
  }

  const store = openBlobStore(event);
  const month = currentMonthUtc();
  const limit = getMonthlyLimit();
  const usageKey = `usage/serpapi/${month}`;
  const queryKey = hashQuery(q);

  let currentUsed = 0;
  if (store) {
    try {
      const usageRec = await store.get(usageKey, { type: 'json' });
      currentUsed = Math.max(0, Math.floor(Number(usageRec?.used) || 0));

      // Serve shared cached query results globally at 0 SerpApi credits!
      if (!refresh) {
        const cached = await store.get(queryKey, { type: 'json' });
        if (cached && (cached.candidates?.length || cached.playlists?.length)) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              configured: true,
              cached: true,
              candidates: cached.candidates || [],
              playlists: cached.playlists || [],
              usage: formatUsage(month, currentUsed, limit),
            }),
          };
        }
      }

      // Global hard stop to protect the shared 250/month allowance across all users/devices
      if (currentUsed >= limit) {
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          body: JSON.stringify({
            configured: true,
            cached: false,
            usageLimitReached: true,
            candidates: [],
            playlists: [],
            usage: formatUsage(month, currentUsed, limit),
          }),
        };
      }
    } catch {}
  }

  try {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'youtube');
    url.searchParams.set('search_query', q);
    url.searchParams.set('gl', 'in');
    url.searchParams.set('hl', 'en');
    url.searchParams.set('api_key', apiKey);

    const res = await fetch(url.toString());

    // Record global usage once upstream SerpApi is actually invoked
    if (store) {
      try {
        currentUsed += 1;
        await store.setJSON(usageKey, { month, used: currentUsed, limit, updatedAt: new Date().toISOString() });
      } catch {}
    }

    if (!res.ok) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({
          configured: true,
          cached: false,
          status: res.status,
          candidates: [],
          playlists: [],
          usage: formatUsage(month, currentUsed, limit),
        }),
      };
    }

    const data = await res.json();
    const videos = Array.isArray(data?.video_results) ? data.video_results : [];
    const candidates = videos
      .map((v) => {
        const videoId = extractVideoId(v.link);
        const durationSec = parseDurationToSec(v.length);
        if (!videoId || (durationSec > 0 && durationSec < 65) || durationSec > 1200) return null;
        return {
          videoId,
          title: String(v.title || 'Untitled'),
          channelTitle: String(v.channel?.name || 'YouTube'),
          thumbnail: v.thumbnail?.static || v.thumbnail?.rich || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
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

    // Save globally in Netlify Blobs so future searches from any device cost 0 credits
    if (store && (candidates.length > 0 || playlists.length > 0)) {
      try {
        await store.setJSON(queryKey, {
          q,
          candidates,
          playlists,
          cachedAt: new Date().toISOString(),
        });
      } catch {}
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        configured: true,
        cached: false,
        candidates,
        playlists,
        usage: formatUsage(month, currentUsed, limit),
      }),
    };
  } catch (err) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        configured: true,
        cached: false,
        error: err.message,
        candidates: [],
        playlists: [],
        usage: formatUsage(month, currentUsed, limit),
      }),
    };
  }
}
