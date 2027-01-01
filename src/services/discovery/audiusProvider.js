import { searchAudiusTracks } from '../audiusApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

export const audiusProvider = {
  id: PROVIDER_IDS.AUDIUS,
  isConfigured: () => true,

  async searchSongs(query, { limit = 10 } = {}) {
    const tracks = await searchAudiusTracks(query, limit);
    return (tracks || []).map((t) =>
      normalizeDiscoveryCandidate({
        provider: PROVIDER_IDS.AUDIUS,
        id: t.id,
        title: t.name,
        artist: (t.artists || []).map((a) => a.name).join(', '),
        album: t.album?.name || '',
        durationSec: (t.full_duration_ms || t.duration_ms || 0) / 1000,
        artworkUrl: t.album?.images?.[0]?.url || '',
        playbackType: t.preview_url ? 'full-audio' : 'unavailable',
        raw: t,
      })
    );
  },
};
