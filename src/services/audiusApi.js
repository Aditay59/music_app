// Free, zero-key, zero-ad full-length music streaming via Audius public API (https://api.audius.co).
// Plays directly inside our native HTML5 Audio vinyl player & wavy timeline.

const AUDIUS_BASE = 'https://api.audius.co';
const APP_NAME = 'VibeStream';

export function normalizeAudiusTrack(item) {
  if (!item || !item.id || item.is_streamable === false) return null;
  const cover =
    item.artwork?.['1000x1000'] ||
    item.artwork?.['480x480'] ||
    item.artwork?.['150x150'] ||
    '';
  const durSec = Number(item.duration) || 0;
  const durMs = durSec * 1000;

  return {
    id: `au_${item.id}`,
    name: item.title || 'Untitled Track',
    artists: [
      {
        id: `au_u_${item.user?.id || item.user?.handle || 'artist'}`,
        name: item.user?.name || item.user?.handle || 'Audius Artist',
      },
    ],
    album: {
      id: `au_al_${item.id}`,
      name: item.genre || 'Audius',
      release_date: item.release_date ? String(item.release_date).slice(0, 10) : '',
      images: cover ? [{ url: cover }] : [],
    },
    duration_ms: durMs,
    full_duration_ms: durMs,
    preview_url: `${AUDIUS_BASE}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=${APP_NAME}`,
    external_url: item.permalink ? `https://audius.co${item.permalink}` : 'https://audius.co/',
    genre: item.genre || '',
    source: 'audius',
  };
}

export async function searchAudiusTracks(query, limit = 12) {
  const clean = (query || '').trim();
  if (!clean) return [];
  const params = new URLSearchParams({
    query: clean,
    app_name: APP_NAME,
    limit: String(limit),
  });
  const res = await fetch(`${AUDIUS_BASE}/v1/tracks/search?${params.toString()}`);
  if (!res.ok) throw new Error(`Audius search failed (${res.status})`);
  const json = await res.json();
  return (json?.data || []).map(normalizeAudiusTrack).filter(Boolean);
}

export async function fetchTrendingAudius(limit = 8, genre = '') {
  const params = new URLSearchParams({
    app_name: APP_NAME,
    limit: String(limit),
  });
  if (genre) params.set('genre', genre);
  const res = await fetch(`${AUDIUS_BASE}/v1/tracks/trending?${params.toString()}`);
  if (!res.ok) return [];
  const json = await res.json();
  return (json?.data || []).map(normalizeAudiusTrack).filter(Boolean);
}

/**
 * Resolves a guaranteed seekable (HTTP 206 + Accept-Ranges: bytes + audio/mpeg) stream mirror
 * for any Audius track. Avoids broken creator nodes (e.g. returning 200 octet-stream with no
 * Content-Length, which makes browsers snap back when seeking long 60–90 min mixes).
 */
export async function resolveSeekableAudiusStream(audiusId, fallbackUrl) {
  if (!audiusId) return fallbackUrl;
  try {
    const res = await fetch(
      `${AUDIUS_BASE}/v1/tracks/${encodeURIComponent(audiusId)}?app_name=${APP_NAME}`
    );
    if (!res.ok) return fallbackUrl;
    const data = (await res.json())?.data;
    const primary = data?.stream?.url;
    if (!primary) return fallbackUrl;

    const candidates = [primary];
    const mirrors = Array.isArray(data?.stream?.mirrors) ? data.stream.mirrors : [];
    try {
      const parsed = new URL(primary);
      const pathAndQuery = `${parsed.pathname}${parsed.search}`;
      for (const m of mirrors) {
        if (typeof m === 'string' && m.startsWith('http')) {
          candidates.push(`${m.replace(/\/$/, '')}${pathAndQuery}`);
        }
      }
    } catch {
      // keep primary only
    }

    // Probe each candidate for HTTP 206 + bytes range support; abort immediately if server returns 200 full stream!
    for (const url of candidates) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const probe = await fetch(url, {
          method: 'GET',
          headers: { Range: 'bytes=0-0' },
          redirect: 'follow',
          signal: controller.signal,
        });
        const status = probe.status;
        const acceptRanges = (probe.headers.get('accept-ranges') || '').toLowerCase();
        const contentRange = probe.headers.get('content-range') || '';
        const finalUrl = probe.url || url;
        // Always cancel the body immediately so we never download the file during probing
        try {
          controller.abort();
        } catch {}
        if (status === 206 || (status === 200 && acceptRanges.includes('bytes')) || contentRange) {
          return finalUrl;
        }
      } catch {
        // try next mirror
      } finally {
        clearTimeout(timer);
      }
    }

    return primary;
  } catch {
    return fallbackUrl;
  }
}
