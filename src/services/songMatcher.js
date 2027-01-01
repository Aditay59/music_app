// Shared track normalization, duplicate detection, and playback-availability helpers.
// Ensures VibeStream never assumes a metadata provider automatically grants full-length playback.

const VERSION_NOISE_RE =
  /\(\s*(feat\.?|ft\.?|from\b|explicit|clean|single|album|bonus|deluxe|original|motion picture)[^)]*\)/gi;
const BRACKET_NOISE_RE =
  /\[\s*(feat\.?|ft\.?|from\b|explicit|clean|single|album|bonus|deluxe)[^\]]*\]/gi;

export function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Only offer an imported recording when its metadata identifies one playable local file.
export function findLocalVideoMatch(video, playlists) {
  const title = normalizeText((video.title || '').replace(/\s*[(\[]official (?:music video|video|audio)[)\]]\s*$/i, ''));
  const channel = normalizeText((video.channelTitle || '').replace(/\s*-\s*Topic$/i, ''));
  if (!title || !channel) return null;

  let match = null;
  for (const playlist of playlists) {
    for (const track of playlist.tracks || []) {
      if (track.source !== 'local' || !track.id || !track.preview_url?.startsWith('blob:')) continue;
      const artist = normalizeText(track.artists?.[0]?.name);
      const name = normalizeText(track.name);
      if (!artist || artist === 'local file' || !name) continue;
      const matchesTitle = title === name && channel === artist;
      if (!matchesTitle && title !== `${artist} ${name}`) continue;
      const seconds = (track.full_duration_ms || track.duration_ms) / 1000;
      if (seconds > 0 && video.durationSec > 0 && Math.abs(seconds - video.durationSec) > 5) continue;
      if (match && match.id !== track.id) return null;
      match = track;
    }
  }
  return match;
}

export function trackFingerprint(track) {
  const title = String(track?.name || track?.title || '')
    .toLowerCase()
    .replace(VERSION_NOISE_RE, ' ')
    .replace(BRACKET_NOISE_RE, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const rawArtist =
    track?.artists?.[0]?.name || track?.artist || '';
  const primaryArtist = String(rawArtist)
    .toLowerCase()
    .split(/[,&]|feat\.?|ft\./i)[0]
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return title ? `${title}|${primaryArtist}` : '';
}

export function dedupeTracks(list, limit) {
  const seenIds = new Set();
  const seenKeys = new Set();
  const out = [];
  for (const t of list || []) {
    if (!t?.id) continue;
    const key = trackFingerprint(t);
    if (seenIds.has(t.id) || (key && seenKeys.has(key))) continue;
    seenIds.add(t.id);
    if (key) seenKeys.add(key);
    out.push(t);
    if (limit && out.length >= limit) break;
  }
  return out;
}

export function getPlaybackAvailability(track) {
  if (!track) return 'unavailable';
  const source = track.source || track.provider || 'unknown';
  if (source === 'local') return track.preview_url ? 'full-audio' : 'unavailable';
  if (source === 'audius') return track.preview_url ? 'full-audio' : 'unavailable';
  if (source === 'youtube') return track.videoId || track.id?.startsWith('yt_') ? 'full-embed' : 'unavailable';
  if (source === 'itunes') return track.preview_url ? 'preview' : 'unavailable';
  if (source === 'spotify') return track.preview_url ? 'preview' : 'full-embed';
  return track.preview_url ? 'preview' : 'unavailable';
}

export function toCommonTrack(raw) {
  if (!raw || !raw.id) return null;
  const provider = raw.source || raw.provider || 'unknown';
  const availability = getPlaybackAvailability(raw);
  return {
    id: raw.id,
    title: raw.name || raw.title || 'Unknown Track',
    artist: (raw.artists || []).map((a) => a.name).filter(Boolean).join(', ') || raw.artist || 'Unknown Artist',
    album: raw.album?.name || raw.album || 'Single',
    artworkUrl: raw.album?.images?.[0]?.url || raw.artworkUrl || '',
    durationMs: raw.full_duration_ms || raw.duration_ms || 0,
    previewUrl: provider === 'itunes' ? raw.preview_url || null : null,
    provider,
    providerTrackId: String(raw.id),
    playbackAvailability: availability,
    playbackProvider: availability === 'unavailable' ? null : provider,
    playbackReference: raw.preview_url || raw.external_url || null,
  };
}

export function getTrackCapabilities(track) {
  const availability = getPlaybackAvailability(track);
  return {
    availability,
    isFullLength: availability === 'full-audio' || availability === 'full-embed',
    isPreview: availability === 'preview',
    canSeek: availability === 'full-audio' || availability === 'preview',
    canApplyEq: availability === 'full-audio' || availability === 'preview',
    canMatchYouTube: (track?.source || track?.provider) === 'itunes',
  };
}

const VARIANT_GUARD_RE =
  /\b(remix|slowed|reverb|8d|nightcore|sped up|lofi|lo-fi|mashup|cover|karaoke|instrumental|tribute|parody|reaction|tutorial|acoustic|live|concert|ringtone|status|#shorts|shorts|ytshorts|vocals only|refix|edit)\b/i;

/**
 * Strictly matches an Audius track against a reference track (e.g. iTunes metadata).
 * Avoids remixes, covers, karaoke, slowed/reverb, edits, and mismatched durations.
 */
export function findStrictAudiusMatch(targetTrack, audiusList = []) {
  if (!targetTrack || !Array.isArray(audiusList) || !audiusList.length) return null;

  const targetTitleRaw = String(targetTrack.name || targetTrack.title || '');
  const targetArtistRaw =
    targetTrack.artists?.[0]?.name || targetTrack.artist || '';
  const targetTitleNorm = normalizeText(
    targetTitleRaw.replace(VERSION_NOISE_RE, ' ').replace(BRACKET_NOISE_RE, ' ')
  );
  const targetArtistNorm = normalizeText(targetArtistRaw.split(/[,&]|feat\.?|ft\./i)[0]);
  const queryNorm = `${targetTitleNorm} ${targetArtistNorm}`.trim();
  const wantsVariant = VARIANT_GUARD_RE.test(targetTitleRaw.toLowerCase());
  const expectedSec = (targetTrack.full_duration_ms || targetTrack.duration_ms || 0) / 1000;
  const artistTokens = targetArtistNorm.split(' ').filter((w) => w.length >= 2);

  if (!targetTitleNorm) return null;

  let best = null;
  for (const cand of audiusList) {
    if (!cand || cand.source !== 'audius' || !cand.preview_url) continue;
    const candTitleRaw = String(cand.name || '');
    const candTitleLower = candTitleRaw.toLowerCase();
    const candTitleNorm = normalizeText(
      candTitleRaw.replace(VERSION_NOISE_RE, ' ').replace(BRACKET_NOISE_RE, ' ')
    );
    const candArtistNorm = normalizeText(cand.artists?.[0]?.name || '');
    const durSec = (cand.full_duration_ms || cand.duration_ms || 0) / 1000;

    if (!wantsVariant && VARIANT_GUARD_RE.test(candTitleLower)) continue;
    if (durSec > 0 && durSec < 65) continue;

    // Require strong title identity AND artist mention (either in uploader handle or track title)
    const exactTitle = candTitleNorm === targetTitleNorm;
    const hasTitle = exactTitle || candTitleNorm.includes(targetTitleNorm);
    const hasArtist =
      (targetArtistNorm &&
        (candArtistNorm.includes(targetArtistNorm) || candTitleNorm.includes(targetArtistNorm))) ||
      artistTokens.some((tok) => candArtistNorm.includes(tok) || candTitleNorm.includes(tok));

    if (!hasTitle || !hasArtist) continue;

    // If studio duration is known (> 45s), require tight duration match (±10s) to reject wrong recordings
    if (expectedSec > 45 && durSec > 0 && Math.abs(durSec - expectedSec) > 10) {
      continue;
    }

    let score = exactTitle ? 25 : 14;
    if (candArtistNorm.includes(targetArtistNorm)) score += 20;
    else if (hasArtist) score += 10;
    if (expectedSec > 45 && durSec > 0) {
      const diff = Math.abs(durSec - expectedSec);
      if (diff <= 4) score += 15;
      else if (diff <= 10) score += 8;
    }
    if (!queryNorm.includes('remix') && candTitleLower.includes('dj ')) score -= 12;

    if (score >= 30 && (!best || score > best.score)) {
      best = { track: cand, score };
    }
  }

  return best ? best.track : null;
}

/**
 * Checks whether any catalog result (iTunes / Audius) genuinely matches the searched query tokens.
 * Prevents skipping YouTube fallback when iTunes returns loosely related wrong songs (e.g. "HOOD 06" for "hood talk").
 */
export function hasCatalogTitleMatch(query, tracks = []) {
  const stopWords = new Set(['by', 'the', 'a', 'an', 'of', 'in', 'to', 'and', 'for', 'song', 'full', 'audio', 'video', 'official', 'ft', 'feat']);
  const tokens = normalizeText(query)
    .split(' ')
    .filter((w) => w.length >= 2 && !stopWords.has(w));
  if (!tokens.length) return tracks.length > 0;

  return tracks.some((t) => {
    const titleNorm = normalizeText(t?.name || t?.title || '');
    const artistNorm = normalizeText((t?.artists || []).map((a) => a.name).join(' ') || t?.artist || '');
    const combined = `${titleNorm} ${artistNorm}`;
    const hits = tokens.filter((tok) => combined.includes(tok)).length;
    const titleHits = tokens.filter((tok) => titleNorm.includes(tok)).length;
    return titleHits >= 1 && hits / tokens.length >= 0.65;
  });
}

/**
 * Unified Track Identity Model separating authoritative metadata from playback sources.
 */
export function createTrackIdentity(track) {
  if (!track || !track.id) return null;
  const source = track.source || track.provider || 'unknown';
  const albumName = track.album?.name || track.album || '';
  const releaseDate = String(track.album?.release_date || track.releaseDate || '');
  const releaseYear = /^\d{4}/.test(releaseDate) ? Number(releaseDate.slice(0, 4)) : null;

  return {
    id: track.id,
    title: track.name || track.title || 'Unknown Track',
    artist:
      (track.artists || []).map((a) => a.name).filter(Boolean).join(', ') ||
      track.artist ||
      'Unknown Artist',
    album: albumName,
    releaseYear,
    durationMs: track.full_duration_ms || track.duration_ms || 0,
    artworkUrl: track.album?.images?.[0]?.url || track.artworkUrl || '',
    recordingId: track.recordingId || null, // Optional canonical ID (e.g. ISRC/MBID when available)
    providerIds: {
      itunes: source === 'itunes' ? String(track.id).replace(/^it_/, '') : null,
      audius: source === 'audius' ? String(track.id).replace(/^au_/, '') : null,
      youtube: track.videoId || (source === 'youtube' ? String(track.id).replace(/^yt_/, '') : null),
      spotify: source === 'spotify' ? String(track.id) : null,
    },
    playbackAvailability: getPlaybackAvailability(track),
  };
}
