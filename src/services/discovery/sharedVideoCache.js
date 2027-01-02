// Browser client for the shared TuneBox canonical videoId store (/api/tunebox/video-cache).
// Fails silently & quickly so offline/slow connections never delay local playback.

const TIMEOUT_MS = 2500;

async function fetchWithTimeout(url, init = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    return await fetch(url, { ...init, signal: ctrl?.signal });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getSharedVideo(trackKey) {
  const key = String(trackKey || '').trim().toLowerCase();
  if (!key || key.length < 2) return null;
  try {
    const res = await fetchWithTimeout(`/api/tunebox/video-cache?key=${encodeURIComponent(key)}`);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.configured || !data?.hit || !data?.record?.videoId) return null;
    if (data.record.availabilityStatus === 'blocked') return null;
    return data.record;
  } catch {
    return null;
  }
}

export async function saveSharedVideo(record) {
  if (!record?.trackKey || !record?.videoId) return false;
  try {
    const res = await fetchWithTimeout('/api/tunebox/video-cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data?.saved);
  } catch {
    return false;
  }
}

export async function markSharedVideoFailed(trackKey, failedVideoId, reason = 'embed-blocked') {
  if (!trackKey || !failedVideoId) return false;
  try {
    const res = await fetchWithTimeout('/api/tunebox/video-cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark-failed',
        trackKey,
        failedVideoId,
        reason,
      }),
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data?.updated);
  } catch {
    return false;
  }
}

export async function getSharedSerpApiUsage() {
  try {
    const res = await fetchWithTimeout('/api/tunebox/backup/yt-search-backup/usage');
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.configured ? data.usage || null : null;
  } catch {
    return null;
  }
}
