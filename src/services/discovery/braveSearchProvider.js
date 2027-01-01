import { rankExternalYouTubeCandidates } from '../youtubeApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

// Brave Search Video API adapter ($5/mo free credit = 1,000 video searches/month).
// Calls server-side /api/brave-search; BRAVE_SEARCH_API_KEY is NEVER exposed in VITE_* bundles.
export const braveSearchProvider = {
  id: PROVIDER_IDS.BRAVE,

  async searchVideoIds(
    query,
    { maxResults = 10, titleHint = '', artistHint = '', albumHint = '', durationMsHint = 0 } = {}
  ) {
    const q = String(query || '').trim();
    if (!q) return { configured: false, candidates: [] };

    try {
      const res = await fetch(`/api/brave-search?q=${encodeURIComponent(q)}`);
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
            provider: PROVIDER_IDS.BRAVE,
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
