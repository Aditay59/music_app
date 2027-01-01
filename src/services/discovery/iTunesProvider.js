import { searchITunesAlbums, searchITunesTracks } from '../itunesApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

export const iTunesProvider = {
  id: PROVIDER_IDS.ITUNES,
  isConfigured: () => true,

  async searchSongs(query, { limit = 20 } = {}) {
    const tracks = await searchITunesTracks(query, limit);
    return (tracks || []).map((t) =>
      normalizeDiscoveryCandidate({
        provider: PROVIDER_IDS.ITUNES,
        id: t.id,
        title: t.name,
        artist: (t.artists || []).map((a) => a.name).join(', '),
        album: t.album?.name || '',
        durationSec: (t.full_duration_ms || t.duration_ms || 0) / 1000,
        artworkUrl: t.album?.images?.[0]?.url || '',
        playbackType: t.preview_url ? 'preview' : 'unavailable',
        raw: t,
      })
    );
  },

  async searchAlbums(query, { limit = 12 } = {}) {
    return searchITunesAlbums(query, limit);
  },
};
