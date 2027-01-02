import { normalizeDiscoveryCandidate } from './types';

const BASE = '/api/tunebox/lastfm';

export const lastFmProvider = {
  id: 'lastfm',

  async searchSongs(query, { limit = 10 } = {}) {
    if (!query?.trim()) return [];
    const url = `${BASE}?method=track.search&track=${encodeURIComponent(query)}&limit=${limit}`;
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
    if (!title || !artist) return [];
    const url = `${BASE}?method=track.getsimilar&track=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&limit=${limit}`;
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
