import {
  fetchYouTubePlaylistTracks,
  isYouTubeDiscoveryEnabled,
  resolveYouTubeAlbumPlaylistMap,
  searchYouTubeCandidates,
} from '../youtubeApi';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from './types';

export const youTubeDataProvider = {
  id: PROVIDER_IDS.YOUTUBE_DATA,
  isConfigured: () => isYouTubeDiscoveryEnabled(),

  async searchVideoIds(query, opts = {}) {
    // Delegate fallback exclusively to discoveryRouter so SerpApi is never double-called
    // and winning provider attribution ('youtube-data' vs 'serpapi') stays accurate.
    const items = await searchYouTubeCandidates(query, { ...opts, allowInternalBackup: false });
    return (items || []).map((c) =>
      normalizeDiscoveryCandidate({
        provider: PROVIDER_IDS.YOUTUBE_DATA,
        id: `yt_${c.videoId}`,
        videoId: c.videoId,
        title: c.title,
        artist: c.channelTitle || 'YouTube',
        album: opts.albumHint || '',
        durationSec: c.durationSec || 0,
        artworkUrl: c.thumbnail || '',
        playbackType: 'full-embed',
        raw: c,
      })
    );
  },

  async resolveAlbumMap(albumTitle, artistName, tracks = []) {
    return resolveYouTubeAlbumPlaylistMap(albumTitle, artistName, tracks);
  },

  async getPlaylistTracks(playlistIdOrUrl, opts = {}) {
    return fetchYouTubePlaylistTracks(playlistIdOrUrl, opts);
  },
};
