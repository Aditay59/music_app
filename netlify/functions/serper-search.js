// Optional Serper.dev Google Videos overflow backup (2,500 FREE searches, no CC required).
// Queries POST https://google.serper.dev/videos scoped to site:youtube.com/watch
// + shares Netlify Blobs cache so every resolved query runs ONCE globally.
// Set SERPER_API_KEY in GitHub Secrets or Netlify Environment Variables (never VITE_*).

import crypto from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';

const STORE_NAME = 'vs-video-cache';
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DEFAULT_SERPER_LIMIT = 2500;

function parseDurationToSec(lenStr) {
  if (!lenStr) return 0;
  const parts = String(lenStr).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function extractYouTubeId(link) {
  if (!link) return '';
  try {
    const u = new URL(link);
    if (!/youtube\.com|youtu\.be/i.test(u.hostname)) return '';
    const v = u.searchParams.get('v') || (u.hostname.includes('youtu.be') ? u.pathname.slice(1) : '');
    return YT_VIDEO_ID_RE.test(v) ? v : '';
  } catch {
    return '';
  }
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
  return `query/serper/${crypto.createHash('sha256').update(norm).digest('hex')}`;
}

export async function handler(event) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=86400',
  };

  const apiKey = process.env.SERPER_API_KEY || '';
  if (!apiKey) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ configured: false, candidates: [] }),
    };
  }

  const q = String(event.queryStringParameters?.q || '').trim();
  const refresh = String(event.queryStringParameters?.refresh || '') === '1';
  if (!q || q.length < 2) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ error: 'Missing query parameter q', candidates: [] }),
    };
  }

  const store = openBlobStore(event);
  const queryKey = hashQuery(q);
  const usageKey = 'usage/serper/total';
  const limit = Number(process.env.SERPER_TOTAL_LIMIT) > 0
    ? Math.floor(Number(process.env.SERPER_TOTAL_LIMIT))
    : DEFAULT_SERPER_LIMIT;

  let used = 0;
  if (store) {
    try {
      const usageRec = await store.get(usageKey, { type: 'json' });
      used = Math.max(0, Math.floor(Number(usageRec?.used) || 0));

      if (!refresh) {
        const cached = await store.get(queryKey, { type: 'json' });
        if (cached?.candidates?.length) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              configured: true,
              cached: true,
              candidates: cached.candidates,
              usage: { used, limit, remaining: Math.max(0, limit - used), exhausted: used >= limit },
            }),
          };
        }
      }

      if (used >= limit) {
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          body: JSON.stringify({
            configured: true,
            cached: false,
            usageLimitReached: true,
            candidates: [],
            usage: { used, limit, remaining: 0, exhausted: true },
          }),
        };
      }
    } catch {}
  }

  try {
    const res = await fetch('https://google.serper.dev/videos', {
      method: 'POST',
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: `site:youtube.com/watch ${q}`,
        gl: 'in',
        hl: 'en',
        num: 10,
      }),
    });

    if (store) {
      try {
        used += 1;
        await store.setJSON(usageKey, { used, limit, updatedAt: new Date().toISOString() });
      } catch {}
    }

    if (!res.ok) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ configured: true, cached: false, status: res.status, candidates: [] }),
      };
    }

    const data = await res.json();
    const videos = Array.isArray(data?.videos) ? data.videos : [];
    const seen = new Set();
    const candidates = videos
      .map((v) => {
        const videoId = extractYouTubeId(v.link);
        if (!videoId || seen.has(videoId)) return null;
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

    if (store && candidates.length > 0) {
      try {
        await store.setJSON(queryKey, { q, candidates, cachedAt: new Date().toISOString() });
      } catch {}
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        configured: true,
        cached: false,
        candidates,
        usage: { used, limit, remaining: Math.max(0, limit - used), exhausted: used >= limit },
      }),
    };
  } catch (err) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ configured: true, cached: false, error: err.message, candidates: [] }),
    };
  }
}
