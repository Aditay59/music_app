// Optional Tavily Search overflow backup (1,000+ free credits/month, no CC required).
// Uses search_depth: 'basic' (1 credit per search) restricted to youtube.com watch URLs
// + Netlify Blobs shared query cache + strict global monthly hard cap.
// Set TAVILY_API_KEY in GitHub Secrets or Netlify Environment Variables (never VITE_*).

import crypto from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';

const STORE_NAME = 'vs-video-cache';
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DEFAULT_TAVILY_MONTHLY_LIMIT = 1000;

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

function currentMonthUtc() {
  return new Date().toISOString().slice(0, 7);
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
  return `query/tavily/${crypto.createHash('sha256').update(norm).digest('hex')}`;
}

export async function handler(event) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=86400',
  };

  const apiKey = process.env.TAVILY_API_KEY || '';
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
  const month = currentMonthUtc();
  const queryKey = hashQuery(q);
  const usageKey = `usage/tavily/${month}`;
  const limit = Number(process.env.TAVILY_MONTHLY_LIMIT) > 0
    ? Math.floor(Number(process.env.TAVILY_MONTHLY_LIMIT))
    : DEFAULT_TAVILY_MONTHLY_LIMIT;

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
              usage: { month, used, limit, remaining: Math.max(0, limit - used), exhausted: used >= limit },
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
            usage: { month, used, limit, remaining: 0, exhausted: true },
          }),
        };
      }
    } catch {}
  }

  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: `${q} official audio video`,
        search_depth: 'basic',
        include_domains: ['youtube.com'],
        max_results: 10,
      }),
    });

    if (store) {
      try {
        used += 1;
        await store.setJSON(usageKey, { month, used, limit, updatedAt: new Date().toISOString() });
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
    const results = Array.isArray(data?.results) ? data.results : [];
    const seen = new Set();
    const candidates = results
      .map((r) => {
        const videoId = extractYouTubeId(r.url);
        if (!videoId || seen.has(videoId)) return null;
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
        usage: { month, used, limit, remaining: Math.max(0, limit - used), exhausted: used >= limit },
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
