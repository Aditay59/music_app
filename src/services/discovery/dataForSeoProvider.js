import { rankExternalYouTubeCandidates } from '../youtubeApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

// Optional commercial backup adapter (DataForSEO YouTube SERP Live API).
// Pay-as-you-go: $0.60/1k (Standard) to $2.00/1k (Live ~6s), $50 min deposit (never expires).
// Activated ONLY when backend route /api/dataforseo-search is deployed with server-side credentials.
// Credentials are NEVER exposed in VITE_* frontend bundles.
export const dataForSeoProvider = {
  id: 'dataforseo',

  async searchVideoIds(
    query,
    { maxResults = 10, titleHint = '', artistHint = '', albumHint = '', durationMsHint = 0 } = {}
  ) {
    const q = String(query || '').trim();
    if (!q) return { configured: false, candidates: [] };

    try {
      const res = await fetch(`/api/dataforseo-search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return { configured: false, candidates: [] };
      const data = await res.json().catch(() => null);
      if (!data?.configured) return { configured: false, candidates: [] };

      const rawList = Array.isArray(data?.candidates) ? data.candidates : [];
      const ranked = rankExternalYouTubeCandidates(rawList, {
        titleHint,
        artistHint,
        albumHint,
        rawQuery: q,
        durationMsHint,
      }).slice(0, maxResults);

      return {
        configured: true,
        candidates: ranked.map((c) =>
          normalizeDiscoveryCandidate({
            provider: 'dataforseo',
            id: `yt_${c.videoId}`,
            videoId: c.videoId,
            title: c.title,
            artist: c.channelTitle || 'YouTube',
            album: albumHint || '',
            durationSec: c.durationSec || 0,
            artworkUrl: c.thumbnail || '',
            playbackType: 'full-embed',
            raw: c,
          })
        ),
      };
    } catch {
      return { configured: false, candidates: [] };
    }
  },
};

export { PROVIDER_IDS };
