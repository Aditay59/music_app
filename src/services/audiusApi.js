// Free, zero-key, zero-ad full-length music streaming via Audius public API (https://api.audius.co).
// Plays directly inside our native HTML5 Audio vinyl player & wavy timeline.

const AUDIUS_BASE = '/api/tunebox/audius';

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
    preview_url: `/api/tunebox-media/audius/${encodeURIComponent(item.id)}/stream?mode=proxy`,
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
    limit: String(limit),
  });
  const res = await fetch(`${AUDIUS_BASE}/search?${params.toString()}`);
  if (!res.ok) throw new Error(`Audius search failed (${res.status})`);
  const json = await res.json();
  return (json?.data || []).map(normalizeAudiusTrack).filter(Boolean);
}

export async function fetchTrendingAudius(limit = 8, genre = '') {
  const params = new URLSearchParams({
    limit: String(limit),
  });
  if (genre) params.set('genre', genre);
  const res = await fetch(`${AUDIUS_BASE}/trending?${params.toString()}`);
  if (!res.ok) return [];
  const json = await res.json();
  return (json?.data || []).map(normalizeAudiusTrack).filter(Boolean);
}

export async function resolveSeekableAudiusStream(audiusId, fallbackUrl) {
  return audiusId ? `/api/tunebox-media/audius/${encodeURIComponent(audiusId)}/stream?mode=proxy` : fallbackUrl;
}
