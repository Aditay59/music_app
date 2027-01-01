// Shared normalized contract for VibeStream's modular DiscoveryProvider adapters.
// Discovery NEVER implies playback rights — playbackType is strictly factual.

export const PROVIDER_IDS = {
  ITUNES: 'itunes',
  AUDIUS: 'audius',
  YOUTUBE_DATA: 'youtube-data',
  SERPER: 'serper',
  SERPAPI: 'serpapi',
  TAVILY: 'tavily',
  BRAVE: 'brave',
};

export const DISCOVERY_CAPABILITIES = {
  [PROVIDER_IDS.ITUNES]: {
    songSearch: true,
    albumSearch: true,
    playlistSearch: false,
    returnsVideoIds: false,
    playbackType: 'preview',
    requiresKey: false,
  },
  [PROVIDER_IDS.AUDIUS]: {
    songSearch: true,
    albumSearch: false,
    playlistSearch: true,
    returnsVideoIds: false,
    playbackType: 'full-audio',
    requiresKey: false,
  },
  [PROVIDER_IDS.YOUTUBE_DATA]: {
    songSearch: true,
    albumSearch: true, // OLAK5uy_ playlists via 1-call album resolver
    playlistSearch: true,
    returnsVideoIds: true,
    playbackType: 'full-embed',
    requiresKey: true,
  },
  [PROVIDER_IDS.SERPER]: {
    songSearch: true,
    albumSearch: false,
    playlistSearch: false,
    returnsVideoIds: true,
    playbackType: 'full-embed',
    requiresKey: true, // server-side SERPER_API_KEY only (2,500 free, no CC)
  },
  [PROVIDER_IDS.SERPAPI]: {
    songSearch: true,
    albumSearch: false,
    playlistSearch: true,
    returnsVideoIds: true,
    playbackType: 'full-embed',
    requiresKey: true, // server-side SERPAPI_API_KEY only (250/mo free, no CC)
  },
  [PROVIDER_IDS.TAVILY]: {
    songSearch: true,
    albumSearch: false,
    playlistSearch: false,
    returnsVideoIds: true,
    playbackType: 'full-embed',
    requiresKey: true, // server-side TAVILY_API_KEY only (1,000+/mo free, no CC)
  },
  [PROVIDER_IDS.BRAVE]: {
    songSearch: true,
    albumSearch: false,
    playlistSearch: false,
    returnsVideoIds: true,
    playbackType: 'full-embed',
    requiresKey: true, // server-side BRAVE_SEARCH_API_KEY only ($5/mo credit = 1,000/mo free)
  },
};

export function normalizeDiscoveryCandidate({
  provider,
  id,
  title,
  artist = '',
  album = '',
  durationSec = 0,
  artworkUrl = '',
  videoId = null,
  playbackType = 'unavailable',
  raw = null,
}) {
  return {
    provider,
    id: String(id || videoId || ''),
    title: String(title || 'Untitled').trim(),
    artist: String(artist || 'Unknown Artist').trim(),
    album: String(album || '').trim(),
    durationSec: Math.max(0, Math.round(Number(durationSec) || 0)),
    artworkUrl: String(artworkUrl || ''),
    videoId: videoId || null,
    playbackType, // 'full-audio' | 'full-embed' | 'preview' | 'unavailable'
    isFullLength: playbackType === 'full-audio' || playbackType === 'full-embed',
    raw,
  };
}
