import { rankExternalYouTubeCandidates } from '../youtubeApi';
import {
  canCallSerpApi,
  getSerpApiUsage,
  recordSerpApiUsage,
  syncSerpApiUsage,
} from './serpApiUsage';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

// Calls our own backend route (/api/yt-search-backup), served by:
//   - Vite dev middleware locally (reads SERPAPI_API_KEY from .env server-side + .vs-dev-blobs.json)
//   - Netlify Function in production (reads SERPAPI_API_KEY from Netlify env vars + Netlify Blobs)
// Secret key is NEVER exposed in VITE_* frontend bundles.
export const serpApiProvider = {
  id: PROVIDER_IDS.SERPAPI,
  getUsage: getSerpApiUsage,

  async searchVideoIds(
    query,
    { maxResults = 10, titleHint = '', artistHint = '', albumHint = '', durationMsHint = 0 } = {}
  ) {
    const q = String(query || '').trim();
    if (!q) return { configured: false, candidates: [], usage: getSerpApiUsage() };

    if (!canCallSerpApi()) {
      return {
        configured: true,
        candidates: [],
        usageLimitReached: true,
        usage: getSerpApiUsage(),
      };
    }

    try {
      const res = await fetch(`/api/yt-search-backup?q=${encodeURIComponent(q)}`);
      if (!res.ok) return { configured: false, candidates: [], usage: getSerpApiUsage() };
      const data = await res.json().catch(() => null);
      if (!data?.configured) return { configured: false, candidates: [], usage: getSerpApiUsage() };

      // Prefer authoritative server usage (Netlify Blobs global counter) when returned;
      // only increment client counter for real uncached upstream calls.
      const usage = data.usage
        ? syncSerpApiUsage(data.usage)
        : data.cached
          ? getSerpApiUsage()
          : recordSerpApiUsage(1);

      if (data.usageLimitReached) {
        return {
          configured: true,
          candidates: [],
          playlists: [],
          cached: false,
          usageLimitReached: true,
          usage,
        };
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
        usage,
        usageLimitReached: false,
        playlists: Array.isArray(data?.playlists) ? data.playlists : [],
        candidates: ranked.map((c) =>
          normalizeDiscoveryCandidate({
            provider: PROVIDER_IDS.SERPAPI,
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
      return { configured: false, candidates: [], usage: getSerpApiUsage() };
    }
  },
};
