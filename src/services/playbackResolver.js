// Strict playback priority resolver for VibeStream:
//   1. Audius full-length track (only when strict identity check passes + streamable)
//   2. Official YouTube embedded playback (ranked, Shorts-filtered, auto-fallback on 100/101/150/153)
//   3. iTunes 30-second preview (honestly labeled preview fallback)
//   4. Unavailable state (when no appropriate authorized source exists)

import { searchAudiusTracks, resolveSeekableAudiusStream } from './audiusApi';
import { discoverYouTubeVideoCandidates } from './discovery/discoveryRouter';
import { buildCanonicalTrackKey, saveCanonicalVideo } from './discovery/canonicalVideoStore';
import { findStrictAudiusMatch } from './songMatcher';

export async function resolveBestPlaybackSource(targetTrack) {
  if (!targetTrack) {
    return { provider: 'unavailable', availability: 'unavailable', reason: 'No track selected.' };
  }

  // Already a full-length native track (local file or direct Audius pick)
  if (targetTrack.source === 'local' || targetTrack.source === 'audius') {
    return {
      provider: targetTrack.source,
      availability: 'full-audio',
      track: targetTrack,
      reason: targetTrack.source === 'local' ? 'Local full-length file.' : 'Direct Audius full-length stream.',
    };
  }

  const title = targetTrack.name || '';
  const artistRaw = targetTrack.artists?.[0]?.name || '';
  const artist = artistRaw && artistRaw !== 'Unknown Artist' && artistRaw !== 'Local File' ? artistRaw : '';
  const query = `${title} ${artist}`.trim();

  // 1. Try strict Audius full-length match first (never accepts remixes/covers/wrong durations)
  try {
    const audiusHits = await searchAudiusTracks(query, 8);
    const strictMatch = findStrictAudiusMatch(targetTrack, audiusHits);
    if (strictMatch) {
      const audiusId = String(strictMatch.id || '').replace(/^au_/, '');
      const seekableUrl = await resolveSeekableAudiusStream(audiusId, strictMatch.preview_url);
      return {
        provider: 'audius',
        availability: 'full-audio',
        track: { ...strictMatch, preview_url: seekableUrl || strictMatch.preview_url },
        reason: `Matched Audius full-length recording (${strictMatch.artists?.[0]?.name || 'Audius'}).`,
      };
    }
  } catch {
    // Fall through cleanly to YouTube
  }

  // 2. If this track already came with a pre-matched YouTube candidate (e.g. 1-call album resolver!),
  // save permanently to IndexedDB and play immediately with 0 extra search_list quota!
  if (targetTrack.ytCandidate?.videoId) {
    const tk = buildCanonicalTrackKey(title, artist);
    if (tk) {
      saveCanonicalVideo({
        trackKey: tk,
        videoId: targetTrack.ytCandidate.videoId,
        title: targetTrack.ytCandidate.title || title,
        artist,
        channel: targetTrack.ytCandidate.channelTitle || 'YouTube',
        duration: targetTrack.ytCandidate.durationSec || 0,
        provider: 'youtube-playlist',
        verificationStatus: 'verified',
        availabilityStatus: 'embeddable',
      }).catch(() => {});
    }
    return {
      provider: 'youtube',
      availability: 'full-embed',
      candidates: [targetTrack.ytCandidate],
      initialIndex: 0,
      reason: 'Matched from album YouTube playlist (0 extra search quota).',
    };
  }

  // 3. Centralized multi-source YouTube discovery:
  //    Permanent IndexedDB -> in-flight dedupe -> configured order (YT Data API v3 -> SerpApi -> DataForSEO)
  {
    const cleanTitle = title
      .replace(/[\(\[][^\)\]]*(feat\.?|ft\.?|remix|prod\.?|single|ep|deluxe|version|original motion picture)[^\)\]]*[\)\]]/gi, '')
      .replace(/\s*-\s*(single|ep)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanArtist = artist.split(/[,&]| feat\.?| ft\.?/i)[0].trim();

    try {
      let res = await discoverYouTubeVideoCandidates(query, {
        maxResults: 15,
        titleHint: cleanTitle || title,
        artistHint: cleanArtist || artist,
        albumHint: targetTrack.album?.name || '',
        durationMsHint: targetTrack.full_duration_ms || targetTrack.duration_ms || 0,
      });
      // Retry with simplified title + primary artist when featuring/edition tags caused 0 hits
      if (!res.candidates.length && !res.quotaLimited && cleanTitle && (cleanTitle !== title || cleanArtist !== artist)) {
        res = await discoverYouTubeVideoCandidates(`${cleanTitle} ${cleanArtist}`.trim(), {
          maxResults: 15,
          titleHint: cleanTitle,
          artistHint: cleanArtist,
          albumHint: '',
          durationMsHint: targetTrack.full_duration_ms || targetTrack.duration_ms || 0,
        });
      }
      if (res.candidates.length > 0) {
        return {
          provider: 'youtube',
          availability: 'full-embed',
          discoverySource: res.source,
          cacheHit: Boolean(res.cacheHit),
          candidates: res.candidates.map((c) => c.raw || {
            videoId: c.videoId,
            title: c.title,
            channelTitle: c.artist,
            thumbnail: c.artworkUrl,
            durationSec: c.durationSec,
          }),
          initialIndex: 0,
          reason: res.cacheHit
            ? 'Matched from permanent IndexedDB canonical cache (0 quota).'
            : `Matched via ${res.source} (${res.candidates.length} candidate${res.candidates.length === 1 ? '' : 's'}).`,
        };
      }
    } catch {
      // Fall through cleanly to honest iTunes preview
    }
  }

  // 3. Authorized iTunes 30-second preview (honestly labeled as preview only)
  if (targetTrack.preview_url) {
    return {
      provider: 'itunes',
      availability: 'preview',
      track: targetTrack,
      reason: 'Full-length source unavailable; playing official 30-second iTunes preview.',
    };
  }

  // 4. Unavailable
  return {
    provider: 'unavailable',
    availability: 'unavailable',
    reason: 'No authorized playback source is available for this track.',
  };
}
