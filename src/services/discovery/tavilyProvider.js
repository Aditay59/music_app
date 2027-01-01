import { rankExternalYouTubeCandidates } from '../youtubeApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

// Tavily Search adapter (1,000+ free credits/month, no CC required).
// Calls server-side /api/tavily-search; TAVILY_API_KEY is NEVER exposed in VITE_* bundles.
export const tavilyProvider = {
  id: PROVIDER_IDS.TAVILY,

  async searchVideoIds(
    query,
    { maxResults = 10, titleHint = '', artistHint = '', albumHint = '', durationMsHint = 0 } = {}
  ) {
    const q = String(query || '').trim();
    if (!q) return { configured: false, candidates: [] };

    try {
      const res = await fetch(`/api/tavily-search?q=${encodeURIComponent(q)}`);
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
            provider: PROVIDER_IDS.TAVILY,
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
