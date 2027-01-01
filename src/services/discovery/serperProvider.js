import { rankExternalYouTubeCandidates } from '../youtubeApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

// Serper.dev Google Videos adapter (2,500 free searches, no CC required).
// Calls server-side /api/serper-search; SERPER_API_KEY is NEVER exposed in VITE_* bundles.
export const serperProvider = {
  id: PROVIDER_IDS.SERPER,

  async searchVideoIds(
    query,
    { maxResults = 10, titleHint = '', artistHint = '', albumHint = '', durationMsHint = 0 } = {}
  ) {
    const q = String(query || '').trim();
    if (!q) return { configured: false, candidates: [] };

    try {
      const res = await fetch(`/api/serper-search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return { configured: false, candidates: [] };
      const data = await res.json().catch(() => null);
      if (!data?.configured) return { configured: false, candidates: [] };
      if (data.usageLimitReached) {
        return { configured: true, candidates: [], usageLimitReached: true, usage: data.usage || null };
      }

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
        cached: Boolean(data.cached),
        usage: data.usage || null,
        candidates: ranked.map((c) =>
          normalizeDiscoveryCandidate({
            provider: PROVIDER_IDS.SERPER,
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
