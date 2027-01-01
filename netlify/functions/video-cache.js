// Shared persistent canonical videoId cache + global SerpApi usage counter using Netlify Blobs.
// Zero extra accounts, zero extra secrets — lives inside the same Netlify site.
// Store name: 'vs-video-cache'
//   - track/<sha256(trackKey)> : canonical { trackKey, videoId, title, artist, channel, duration, provider, ... }
//   - query/<sha256(normQuery)>: cached SerpApi query { candidates, playlists, cachedAt }
//   - usage/serpapi/YYYY-MM    : global monthly SerpApi counter { month, used, limit }

import crypto from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';

const STORE_NAME = 'vs-video-cache';
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_PROVIDERS = new Set([
  'youtube-data',
  'youtube-playlist',
  'serpapi',
  'dataforseo',
  'youtube-data-legacy',
  'youtube-playlist-legacy',
]);
const ALLOWED_AVAILABILITY = new Set(['embeddable', 'blocked']);
const MAX_BODY_BYTES = 2048;
const DEFAULT_SERPAPI_LIMIT = 250;

function json(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

function hashKey(prefix, value) {
  const normalized = String(value || '').trim().toLowerCase();
  return `${prefix}/${crypto.createHash('sha256').update(normalized).digest('hex')}`;
}

function currentMonthUtc() {
  return new Date().toISOString().slice(0, 7);
}

function getSerpApiLimit() {
  const raw = Number(process.env.SERPAPI_MONTHLY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_SERPAPI_LIMIT;
}

function openBlobStore(event) {
  try {
    connectLambda(event);
    return getStore(STORE_NAME);
  } catch {
    return null;
  }
}

function sanitizeRecord(raw) {
  const trackKey = String(raw?.trackKey || '').trim().toLowerCase().slice(0, 160);
  const videoId = String(raw?.videoId || '').trim();
  if (!trackKey || trackKey.length < 2 || !YT_VIDEO_ID_RE.test(videoId)) return null;

  const provider = ALLOWED_PROVIDERS.has(String(raw?.provider || ''))
    ? String(raw.provider)
    : 'youtube-data';
  const availabilityStatus = ALLOWED_AVAILABILITY.has(String(raw?.availabilityStatus || ''))
    ? String(raw.availabilityStatus)
    : 'embeddable';

  return {
    trackKey,
    videoId,
    title: String(raw?.title || '').trim().slice(0, 200),
    artist: String(raw?.artist || '').trim().slice(0, 140),
    channel: String(raw?.channel || '').trim().slice(0, 140),
    duration: Math.max(0, Math.min(36000, Math.round(Number(raw?.duration) || 0))),
    provider,
    verificationStatus: availabilityStatus === 'blocked' ? 'failed' : 'verified',
    lastVerified: new Date().toISOString(),
    region: String(raw?.region || 'IN').trim().toUpperCase().slice(0, 8) || 'IN',
    availabilityStatus,
  };
}

export async function handler(event) {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  const store = openBlobStore(event);
  if (!store) {
    return json(200, { configured: false, hit: false, record: null }, { 'Cache-Control': 'no-store' });
  }

  try {
    if (method === 'GET') {
      const action = String(event.queryStringParameters?.action || '').trim();
      if (action === 'usage') {
        const month = currentMonthUtc();
        const limit = getSerpApiLimit();
        const usageRec = await store.get(`usage/serpapi/${month}`, { type: 'json' });
        const used = Math.max(0, Math.floor(Number(usageRec?.used) || 0));
        return json(
          200,
          {
            configured: true,
            usage: {
              month,
              used,
              limit,
              remaining: Math.max(0, limit - used),
              softWarning: used >= Math.max(1, limit - 20) && used < limit,
              exhausted: used >= limit,
            },
          },
          { 'Cache-Control': 'no-store' }
        );
      }

      const trackKey = String(event.queryStringParameters?.key || '').trim().toLowerCase();
      if (!trackKey || trackKey.length < 2 || trackKey.length > 160) {
        return json(400, { configured: true, error: 'Missing or invalid key parameter', hit: false, record: null });
      }

      const record = await store.get(hashKey('track', trackKey), { type: 'json' });
      if (!record || !record.videoId || record.availabilityStatus === 'blocked') {
        return json(200, { configured: true, hit: false, record: null }, { 'Cache-Control': 'no-store' });
      }

      return json(
        200,
        { configured: true, hit: true, record },
        { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400' }
      );
    }

    if (method === 'POST') {
      const rawBody = String(event.body || '');
      if (rawBody.length > MAX_BODY_BYTES) {
        return json(413, { configured: true, saved: false, error: 'Payload too large' });
      }
      let payload = null;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return json(400, { configured: true, saved: false, error: 'Invalid JSON body' });
      }

      if (payload?.action === 'mark-failed') {
        const trackKey = String(payload?.trackKey || '').trim().toLowerCase().slice(0, 160);
        const failedVideoId = String(payload?.failedVideoId || '').trim();
        if (!trackKey || !YT_VIDEO_ID_RE.test(failedVideoId)) {
          return json(400, { configured: true, updated: false, error: 'Invalid trackKey or failedVideoId' });
        }
        const blobKey = hashKey('track', trackKey);
        const existing = await store.get(blobKey, { type: 'json' });
        if (!existing || existing.videoId !== failedVideoId) {
          return json(200, { configured: true, updated: false });
        }
        await store.setJSON(blobKey, {
          ...existing,
          verificationStatus: 'failed',
          availabilityStatus: 'blocked',
          failureReason: String(payload?.reason || 'embed-blocked').slice(0, 64),
          lastVerified: new Date().toISOString(),
        });
        return json(200, { configured: true, updated: true });
      }

      const record = sanitizeRecord(payload);
      if (!record) {
        return json(400, { configured: true, saved: false, error: 'Invalid canonical record payload' });
      }

      await store.setJSON(hashKey('track', record.trackKey), record);
      return json(200, { configured: true, saved: true, record }, { 'Cache-Control': 'no-store' });
    }

    return json(405, { configured: true, error: 'Method not allowed' });
  } catch (err) {
    return json(200, { configured: false, hit: false, error: String(err?.message || 'Blobs error') }, { 'Cache-Control': 'no-store' });
  }
}
