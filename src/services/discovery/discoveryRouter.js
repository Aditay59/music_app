import { audiusProvider } from './audiusProvider';
import {
  buildCanonicalTrackKey,
  getCanonicalVideo,
  migrateLegacyCachesToIndexedDb,
  saveCanonicalVideo,
} from './canonicalVideoStore';
import { braveSearchProvider } from './braveSearchProvider';
import { dataForSeoProvider } from './dataForSeoProvider';
import { iTunesProvider } from './iTunesProvider';
import { lastFmProvider } from './lastFmProvider';
import { listenBrainzProvider } from './listenBrainzProvider';
import { serpApiProvider } from './serpApiProvider';
import { serperProvider } from './serperProvider';
import { tavilyProvider } from './tavilyProvider';
import { getSerpApiUsage } from './serpApiUsage';
import { getSharedVideo, saveSharedVideo } from './sharedVideoCache';
import { youTubeDataProvider } from './youTubeDataProvider';
import { PROVIDER_IDS } from './types';

// Concurrent in-flight request deduplication (prevents duplicate quota hits on rapid clicks!)
const inFlightLookups = new Map();
let migrationTriggered = false;

export const DEFAULT_PROVIDER_ORDER = [
  PROVIDER_IDS.YOUTUBE_DATA,
  PROVIDER_IDS.SERPER,
  PROVIDER_IDS.SERPAPI,
  PROVIDER_IDS.TAVILY,
  PROVIDER_IDS.BRAVE,
  'dataforseo',
];

const SUPPORTED_VIDEO_PROVIDERS = new Set(DEFAULT_PROVIDER_ORDER);
const PROVIDER_ORDER_KEY = 'vs_discovery_provider_order_v1';
let runtimeProviderOrder = null;

function sanitizeOrder(order) {
  const list = Array.isArray(order)
    ? order
    : String(order || '')
        .split(',')
        .map((s) => s.trim().toLowerCase());
  const valid = [...new Set(list.filter((id) => SUPPORTED_VIDEO_PROVIDERS.has(id)))];
  return valid.length > 0 ? valid : [...DEFAULT_PROVIDER_ORDER];
}

export function getDiscoveryProviderOrder() {
  if (runtimeProviderOrder?.length) return [...runtimeProviderOrder];
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = JSON.parse(localStorage.getItem(PROVIDER_ORDER_KEY) || 'null');
      if (Array.isArray(saved) && saved.length) return sanitizeOrder(saved);
    }
  } catch {}
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  if (env.VITE_DISCOVERY_PROVIDER_ORDER) {
    return sanitizeOrder(env.VITE_DISCOVERY_PROVIDER_ORDER);
  }
  return [...DEFAULT_PROVIDER_ORDER];
}

export function setDiscoveryProviderOrder(order) {
  runtimeProviderOrder = sanitizeOrder(order);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROVIDER_ORDER_KEY, JSON.stringify(runtimeProviderOrder));
    }
  } catch {}
  return [...runtimeProviderOrder];
}

function ensureMigration() {
  if (migrationTriggered) return;
  migrationTriggered = true;
  migrateLegacyCachesToIndexedDb().catch(() => {});
}

/**
 * Single-user optimal YouTube videoId discovery pipeline:
 *   1. Permanent IndexedDB canonical videoId store (0 quota, NEVER expires at 30 days)
 *   2. Concurrent in-flight deduplication (1 external call per song even if requested twice)
 *   3. Configurable provider priority order (default: YouTube Data API v3 -> SerpApi -> DataForSEO)
 *   4. Authority scoring applied consistently to all providers (exact title, artist/Topic/VEVO/label,
 *      duration match, remix/cover/fan-lyric penalties)
 *   5. Persist verified winning videoId permanently into IndexedDB!
 *
 * Excluded unofficial adapters (documented rationale):
 *   - ytmusicapi / youtubei.js / Python innertube: undocumented InnerTube protocol; violates YouTube Terms,
 *     breaks silently on schema updates, and triggers cloud/datacenter IP bot blocks.
 *   - Invidious / Piped public proxies: unstable volunteer nodes, frequent 429s, no SLA.
 */
export async function discoverYouTubeVideoCandidates(query, opts = {}) {
  ensureMigration();
  const q = String(query || '').trim();
  if (!q) return { source: 'none', candidates: [], quotaLimited: false, cacheHit: false };

  const trackKey = buildCanonicalTrackKey(opts.titleHint || q, opts.artistHint || '');

  // 1. Layer 1: Permanent IndexedDB canonical cache hit -> 0 network, 0 quota forever!
  if (trackKey && !opts.skipCanonicalCache) {
    const cached = await getCanonicalVideo(trackKey);
    if (cached?.videoId) {
      return {
        source: 'canonical-indexeddb',
        cacheHit: true,
        quotaLimited: false,
        providerAttempts: [],
        serpApiUsage: getSerpApiUsage(),
        candidates: [
          {
            provider: cached.provider,
            id: `yt_${cached.videoId}`,
            videoId: cached.videoId,
            title: cached.title || opts.titleHint || q,
            artist: cached.channel || cached.artist || 'YouTube',
            album: opts.albumHint || '',
            durationSec: cached.duration || 0,
            artworkUrl: `https://i.ytimg.com/vi/${cached.videoId}/hqdefault.jpg`,
            playbackType: 'full-embed',
            isFullLength: true,
            raw: {
              videoId: cached.videoId,
              title: cached.title || opts.titleHint || q,
              channelTitle: cached.channel || cached.artist || 'YouTube',
              thumbnail: `https://i.ytimg.com/vi/${cached.videoId}/hqdefault.jpg`,
              durationSec: cached.duration || 0,
            },
          },
        ],
      };
    }

    // 1b. Layer 2: Shared Netlify Blobs store (/api/video-cache) -> 0 YT quota, 0 SerpApi credits!
    const shared = await getSharedVideo(trackKey);
    if (shared?.videoId) {
      // Auto-hydrate Layer 1 IndexedDB so repeat plays on this device cost 0 network calls
      saveCanonicalVideo({ ...shared, trackKey }).catch(() => {});
      return {
        source: 'shared-netlify-blobs',
        cacheHit: true,
        quotaLimited: false,
        providerAttempts: [{ provider: 'shared-netlify-blobs', status: 'hit', count: 1 }],
        serpApiUsage: getSerpApiUsage(),
        candidates: [
          {
            provider: shared.provider || 'youtube-data',
            id: `yt_${shared.videoId}`,
            videoId: shared.videoId,
            title: shared.title || opts.titleHint || q,
            artist: shared.channel || shared.artist || 'YouTube',
            album: opts.albumHint || '',
            durationSec: shared.duration || 0,
            artworkUrl: `https://i.ytimg.com/vi/${shared.videoId}/hqdefault.jpg`,
            playbackType: 'full-embed',
            isFullLength: true,
            raw: {
              videoId: shared.videoId,
              title: shared.title || opts.titleHint || q,
              channelTitle: shared.channel || shared.artist || 'YouTube',
              thumbnail: `https://i.ytimg.com/vi/${shared.videoId}/hqdefault.jpg`,
              durationSec: shared.duration || 0,
            },
          },
        ],
      };
    }
  }

  // 2. Deduplicate concurrent identical requests
  const dedupeKey = trackKey || q.toLowerCase();
  if (inFlightLookups.has(dedupeKey)) {
    return inFlightLookups.get(dedupeKey);
  }

  const providerOrder = opts.providerOrder ? sanitizeOrder(opts.providerOrder) : getDiscoveryProviderOrder();

  const task = (async () => {
    let quotaLimited = false;
    let backupConfigured = false;
    let serpUsageLimitReached = false;
    const providerAttempts = [];

    const persistWinner = async (winner, providerName) => {
      if (!trackKey || !winner?.videoId) return;
      const saved = await saveCanonicalVideo({
        trackKey,
        videoId: winner.videoId,
        title: winner.title || winner.raw?.title || '',
        artist: opts.artistHint || winner.artist || '',
        channel: winner.artist || winner.raw?.channelTitle || 'YouTube',
        duration: winner.durationSec || winner.raw?.durationSec || 0,
        provider: providerName,
        verificationStatus: 'verified',
        availabilityStatus: 'embeddable',
      });
      // Fire-and-forget write to shared Netlify Blobs store so all devices benefit!
      if (saved) saveSharedVideo(saved).catch(() => {});
    };

    const searchOpts = {
      maxResults: opts.maxResults || 10,
      titleHint: opts.titleHint || '',
      artistHint: opts.artistHint || '',
      albumHint: opts.albumHint || '',
      durationMsHint: opts.durationMsHint || 0,
    };

    // 3. Walk configurable provider priority order with graceful fallback
    for (const providerId of providerOrder) {
      if (providerId === PROVIDER_IDS.YOUTUBE_DATA) {
        if (!youTubeDataProvider.isConfigured()) {
          providerAttempts.push({ provider: providerId, status: 'skipped-unconfigured' });
          continue;
        }
        try {
          const hits = await youTubeDataProvider.searchVideoIds(q, { ...opts, ...searchOpts });
          if (hits.length > 0) {
            await persistWinner(hits[0], PROVIDER_IDS.YOUTUBE_DATA);
            providerAttempts.push({ provider: providerId, status: 'hit', count: hits.length });
            return {
              source: PROVIDER_IDS.YOUTUBE_DATA,
              cacheHit: false,
              candidates: hits,
              quotaLimited: false,
              providerAttempts,
              serpApiUsage: getSerpApiUsage(),
            };
          }
          providerAttempts.push({ provider: providerId, status: 'empty', count: 0 });
        } catch (err) {
          const is429 = /429|quota|RESOURCE_EXHAUSTED/i.test(String(err?.message || ''));
          if (is429) quotaLimited = true;
          providerAttempts.push({
            provider: providerId,
            status: is429 ? 'quota-429' : 'error',
            error: String(err?.message || 'error'),
          });
        }
        continue;
      }

      if (providerId === PROVIDER_IDS.SERPAPI) {
        const serp = await serpApiProvider.searchVideoIds(q, searchOpts);
        if (serp.configured) backupConfigured = true;
        if (serp.usageLimitReached) {
          serpUsageLimitReached = true;
          providerAttempts.push({ provider: providerId, status: 'monthly-limit-reached' });
          continue;
        }
        if (serp.candidates.length > 0) {
          await persistWinner(serp.candidates[0], PROVIDER_IDS.SERPAPI);
          providerAttempts.push({ provider: providerId, status: 'hit', count: serp.candidates.length });
          return {
            source: PROVIDER_IDS.SERPAPI,
            cacheHit: false,
            candidates: serp.candidates,
            quotaLimited,
            providerAttempts,
            serpApiUsage: serp.usage || getSerpApiUsage(),
          };
        }
        providerAttempts.push({
          provider: providerId,
          status: serp.configured ? 'empty' : 'unconfigured',
          count: 0,
        });
        continue;
      }

      if (providerId === PROVIDER_IDS.SERPER) {
        const serper = await serperProvider.searchVideoIds(q, searchOpts);
        if (serper.configured) backupConfigured = true;
        if (serper.usageLimitReached) {
          providerAttempts.push({ provider: providerId, status: 'limit-reached' });
          continue;
        }
        if (serper.candidates.length > 0) {
          await persistWinner(serper.candidates[0], PROVIDER_IDS.SERPER);
          providerAttempts.push({ provider: providerId, status: 'hit', count: serper.candidates.length, cached: Boolean(serper.cached) });
          return {
            source: PROVIDER_IDS.SERPER,
            cacheHit: Boolean(serper.cached),
            candidates: serper.candidates,
            quotaLimited,
            providerAttempts,
            serpApiUsage: getSerpApiUsage(),
          };
        }
        providerAttempts.push({
          provider: providerId,
          status: serper.configured ? 'empty' : 'unconfigured',
          count: 0,
        });
        continue;
      }

      if (providerId === PROVIDER_IDS.TAVILY) {
        const tavily = await tavilyProvider.searchVideoIds(q, searchOpts);
        if (tavily.configured) backupConfigured = true;
        if (tavily.usageLimitReached) {
          providerAttempts.push({ provider: providerId, status: 'limit-reached' });
          continue;
        }
        if (tavily.candidates.length > 0) {
          await persistWinner(tavily.candidates[0], PROVIDER_IDS.TAVILY);
          providerAttempts.push({ provider: providerId, status: 'hit', count: tavily.candidates.length, cached: Boolean(tavily.cached) });
          return {
            source: PROVIDER_IDS.TAVILY,
            cacheHit: Boolean(tavily.cached),
            candidates: tavily.candidates,
            quotaLimited,
            providerAttempts,
            serpApiUsage: getSerpApiUsage(),
          };
        }
        providerAttempts.push({
          provider: providerId,
          status: tavily.configured ? 'empty' : 'unconfigured',
          count: 0,
        });
        continue;
      }

      if (providerId === PROVIDER_IDS.BRAVE) {
        const brave = await braveSearchProvider.searchVideoIds(q, searchOpts);
        if (brave.configured) backupConfigured = true;
        if (brave.usageLimitReached) {
          providerAttempts.push({ provider: providerId, status: 'limit-reached' });
          continue;
        }
        if (brave.candidates.length > 0) {
          await persistWinner(brave.candidates[0], PROVIDER_IDS.BRAVE);
          providerAttempts.push({ provider: providerId, status: 'hit', count: brave.candidates.length, cached: Boolean(brave.cached) });
          return {
            source: PROVIDER_IDS.BRAVE,
            cacheHit: Boolean(brave.cached),
            candidates: brave.candidates,
            quotaLimited,
            providerAttempts,
            serpApiUsage: getSerpApiUsage(),
          };
        }
        providerAttempts.push({
          provider: providerId,
          status: brave.configured ? 'empty' : 'unconfigured',
          count: 0,
        });
        continue;
      }

      if (providerId === 'dataforseo') {
        const dfs = await dataForSeoProvider.searchVideoIds(q, searchOpts);
        if (dfs.configured) backupConfigured = true;
        if (dfs.candidates.length > 0) {
          await persistWinner(dfs.candidates[0], 'dataforseo');
          providerAttempts.push({ provider: providerId, status: 'hit', count: dfs.candidates.length });
          return {
            source: 'dataforseo',
            cacheHit: false,
            candidates: dfs.candidates,
            quotaLimited,
            providerAttempts,
            serpApiUsage: getSerpApiUsage(),
          };
        }
        providerAttempts.push({
          provider: providerId,
          status: dfs.configured ? 'empty' : 'unconfigured',
          count: 0,
        });
      }
    }

    return {
      source: 'none',
      cacheHit: false,
      candidates: [],
      quotaLimited,
      backupConfigured,
      serpUsageLimitReached,
      providerAttempts,
      serpApiUsage: getSerpApiUsage(),
      reason: serpUsageLimitReached
        ? 'SerpApi monthly allowance reached and no other provider returned candidates.'
        : quotaLimited
          ? backupConfigured
            ? 'YouTube search quota reached and backup providers returned no embeddable match.'
            : 'YouTube search quota reached and no backup discovery key is configured.'
          : 'No embeddable YouTube video candidates found.',
    };
  })().finally(() => {
    inFlightLookups.delete(dedupeKey);
  });

  inFlightLookups.set(dedupeKey, task);
  return task;
}

export function getDiscoveryProviderRegistry() {
  return {
    providerOrder: getDiscoveryProviderOrder(),
    serpApiUsage: getSerpApiUsage(),
    integrated: [
      { id: 'canonical-indexeddb', role: 'permanent-video-id-cache-local', active: true },
      { id: 'shared-netlify-blobs', role: 'permanent-video-id-cache-global', active: 'netlify-blobs (vs-video-cache)' },
      { id: 'itunes', role: 'metadata-and-30s-preview', active: true },
      { id: 'audius', role: 'native-full-audio', active: true },
      { id: 'youtube-data-v3', role: 'official-video-ids-and-playlists', active: youTubeDataProvider.isConfigured() },
      { id: 'serper', role: 'backup-video-id-overflow-2500-free', active: 'server-env (SERPER_API_KEY)' },
      { id: 'serpapi', role: 'backup-video-id-overflow-250mo-free', active: 'server-env (SERPAPI_API_KEY)' },
      { id: 'tavily', role: 'backup-video-id-overflow-1000mo-free', active: 'server-env (TAVILY_API_KEY)' },
      { id: 'brave', role: 'backup-video-id-overflow-1000mo-free', active: 'server-env (BRAVE_SEARCH_API_KEY)' },
      { id: 'dataforseo', role: 'backup-video-id-overflow', active: 'server-env (DATAFORSEO_LOGIN/PASSWORD)' },
      { id: 'lastfm', role: 'metadata-and-similar-tracks', active: lastFmProvider.isConfigured() },
      { id: 'listenbrainz', role: 'open-metadata-tags', active: true },
    ],
    excludedByOperation: [
      {
        id: 'ytmusicapi / youtubei.js / python-innertube / brohoya-ytm-api',
        operations: 'all operations (metadata search, browse MPREb_, video ID lookup, playback)',
        reason: 'Even metadata/browse calls hit YouTube private undocumented youtubei/v1/* InnerTube endpoints — no separate sanctioned public metadata API exists in these libraries.',
      },
      {
        id: 'invidious / piped',
        operations: 'public instance search & playlist proxy APIs',
        reason: 'Both wrap unofficial YouTube extraction without official API authorization; public networks suffer widespread 429/bot blocks with no SLA.',
      },
      {
        id: 'musicbrainz',
        operations: 'live browser video ID lookup',
        reason: 'Verified 40% HTTP 503 at polite 1.1s spacing, 0/3 YouTube URL relations, and blocked browser User-Agent header.',
      },
      {
        id: 'deezer',
        operations: 'direct browser search from India',
        reason: 'Verified 0/20 results returned (geo-filtered in IN) and missing Access-Control-Allow-Origin headers.',
      },
    ],
  };
}

export {
  iTunesProvider,
  audiusProvider,
  youTubeDataProvider,
  serperProvider,
  serpApiProvider,
  tavilyProvider,
  braveSearchProvider,
  dataForSeoProvider,
  lastFmProvider,
  listenBrainzProvider,
  getSerpApiUsage,
};
