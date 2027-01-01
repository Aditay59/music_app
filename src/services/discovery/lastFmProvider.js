import { normalizeDiscoveryCandidate } from './types';

// Official Last.fm Web Services adapter (https://www.last.fm/api).
// Browser CORS verified: Access-Control-Allow-Origin: *
// Rate limit: 5 req/sec per IP/key. Metadata discovery ONLY (does NOT return YouTube videoIds).
const LASTFM_KEY = import.meta.env?.VITE_LASTFM_API_KEY || '';
const BASE = 'https://ws.audioscrobbler.com/2.0/';

export const lastFmProvider = {
  id: 'lastfm',
  isConfigured: () => Boolean(LASTFM_KEY && LASTFM_KEY.trim().length > 8),

  async searchSongs(query, { limit = 10 } = {}) {
    if (!this.isConfigured() || !query?.trim()) return [];
    const url = `${BASE}?method=track.search&track=${encodeURIComponent(query)}&limit=${limit}&api_key=${encodeURIComponent(LASTFM_KEY)}&format=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    const tracks = data?.results?.trackmatches?.track || [];
    return tracks.map((t, idx) =>
      normalizeDiscoveryCandidate({
        provider: 'lastfm',
        id: `lfm_${t.mbid || idx}_${encodeURIComponent(t.name || '')}`,
        title: t.name,
        artist: t.artist || 'Unknown Artist',
        artworkUrl: t.image?.[2]?.['#text'] || t.image?.[1]?.['#text'] || '',
        playbackType: 'unavailable', // metadata only — never claim audio playback
        raw: t,
      })
    );
  },

  async getSimilarTracks(title, artist, { limit = 10 } = {}) {
    if (!this.isConfigured() || !title || !artist) return [];
    const url = `${BASE}?method=track.getsimilar&track=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&limit=${limit}&api_key=${encodeURIComponent(LASTFM_KEY)}&format=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    const items = data?.similartracks?.track || [];
    return items.map((t, idx) =>
      normalizeDiscoveryCandidate({
        provider: 'lastfm',
        id: `lfm_sim_${t.mbid || idx}`,
        title: t.name,
        artist: t.artist?.name || 'Unknown Artist',
        durationSec: Number(t.duration) || 0,
        playbackType: 'unavailable',
        raw: t,
      })
    );
  },
};
