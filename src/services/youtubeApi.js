const YT_API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY || '';
const YT_CACHE_KEY = 'vs_yt_candidates_v6';
const YT_HOME_CACHE_KEY = 'vs_home_yt_v3';
const YT_LANG_CACHE_KEY = 'vs_home_yt_lang_v1';
const YT_PLAYLIST_CACHE_KEY = 'vs_yt_playlist_cache_v1';
const YT_SEARCH_BACKOFF_KEY = 'vs_yt_search_backoff_v1';
const YT_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days in localStorage (saves 100/day search_list cap!)
const YT_CACHE_MAX_ENTRIES = 300;
const YT_HOME_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours for home trending cache
const YT_BACKOFF_MS = 1000 * 60 * 15; // 15 min cooldown after 429/quota exhaustion

function isSearchBackedOff() {
  try {
    const until = Number(sessionStorage.getItem(YT_SEARCH_BACKOFF_KEY) || 0);
    return until > Date.now();
  } catch {
    return false;
  }
}

function tripSearchBackoff() {
  try {
    sessionStorage.setItem(YT_SEARCH_BACKOFF_KEY, String(Date.now() + YT_BACKOFF_MS));
  } catch {}
}

const AUTHORITATIVE_LABELS = [
  't series',
  'tseries',
  'sony music india',
  'sonymusicindia',
  'sony music',
  'yrf',
  'yash raj films',
  'zee music company',
  'tips official',
  'saregama music',
  'coke studio',
  'speed records',
  'white hill music',
  'desi melodies',
  'geet mp3',
  'universal music',
  'warner music',
  'atlantic records',
  'republic records',
  'columbia records',
  'interscope',
  'mass appeal',
  'def jam',
  'run up records',
];

const FAN_LYRIC_RE =
  /\b(7clouds|lyrics by|zaini lyrics|lyric channel|marathi lyrics|soul lyrics|sa editor|melody vibes|unique vibes|royal lyrics|lyrics hub)\b/i;

const VARIANT_PENALTY_RE =
  /\b(slowed|reverb|8d|nightcore|sped up|lofi|lo-fi|remix|mashup|hardtekk|hardstyle|phonk|bass boosted|chopped|acoustic|live|concert|cover|tribute|parody|meets berklee|medley|session|unplugged|jukebox)\b/i;

export function hasYouTubeKey() {
  return Boolean(YT_API_KEY && YT_API_KEY.trim().length > 10);
}

function readCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(YT_CACHE_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
    // One-time migration from older sessionStorage cache so existing matches are preserved
    const legacy = JSON.parse(sessionStorage.getItem(YT_CACHE_KEY) || 'null');
    if (legacy && typeof legacy === 'object') {
      try {
        localStorage.setItem(YT_CACHE_KEY, JSON.stringify(legacy));
        sessionStorage.removeItem(YT_CACHE_KEY);
      } catch {}
      return legacy;
    }
    return {};
  } catch {
    return {};
  }
}

function writeCache(cache) {
  try {
    const entries = Object.entries(cache || {});
    const now = Date.now();
    // Prune expired entries first, then keep the newest YT_CACHE_MAX_ENTRIES to stay well under 5MB
    const fresh = entries
      .filter(([, val]) => val && now - (val.ts || 0) < YT_CACHE_TTL_MS)
      .sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0))
      .slice(0, YT_CACHE_MAX_ENTRIES);
    localStorage.setItem(YT_CACHE_KEY, JSON.stringify(Object.fromEntries(fresh)));
  } catch {}
}

function norm(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseIsoDurationSec(iso) {
  const m = String(iso || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function isUnwantedNoise(titleLower, queryNorm, durationSec) {
  const wantsShort = /\b(shorts?|reel|status|ringtone|teaser|promo|snippet|clip)\b/.test(queryNorm);
  if (!wantsShort) {
    if (/#shorts?\b|\bytshorts\b|\bshorts?\b|\bringtone\b|\bwhatsapp status\b|\bstatus video\b/.test(titleLower)) {
      return true;
    }
    if (durationSec > 0 && durationSec < 65) return true;
  }

  const wantsExtra = /\b(reaction|karaoke|tutorial|lesson|guitar|piano|cover|instrumental)\b/.test(queryNorm);
  if (!wantsExtra && /\b(reaction|karaoke|tutorial|guitar lesson|piano tutorial)\b/.test(titleLower)) {
    return true;
  }

  const wantsLong = /\b(mix|mashup|jukebox|nonstop|non-stop|playlist|compilation|album|lofi|lo-fi|hour)\b/.test(queryNorm);
  if (!wantsLong && durationSec > 1200) return true;

  return false;
}

function scoreCandidate(
  item,
  {
    titleHint = '',
    artistHint = '',
    albumHint = '',
    rawQuery = '',
    durationMsHint = 0,
    originalRank = 0,
    total = 1,
    views = 0,
    durationSec = 0,
  } = {}
) {
  const title = decodeHtmlEntities(item?.snippet?.title || '');
  const titleNorm = norm(title);
  const titleLower = title.toLowerCase();
  const descNorm = norm(decodeHtmlEntities(item?.snippet?.description || ''));
  const channelRaw = decodeHtmlEntities(item?.snippet?.channelTitle || '');
  const channelNorm = norm(channelRaw);
  const artistNorm = norm(artistHint);
  const albumNorm = norm(albumHint).replace(/\b(single|ep|deluxe|original motion picture soundtrack)\b/g, '').trim();
  const queryNorm = norm(rawQuery || `${titleHint} ${artistHint}`);
  const titleHintNorm = norm(titleHint);
  const queryTokens = queryNorm.split(' ').filter((w) => w.length >= 2);
  let score = 0;

  // 1. Respect YouTube's native relevance order gently as a tie-breaker
  score += Math.max(0, total - originalRank) * 0.9;

  // 2. Authority FIRST: official artist channel / artist Topic / artist VEVO / major record labels
  // (Never reward unrelated random "- Topic" channels like "GoldZoro - Topic"!)
  const channelClean = channelNorm.replace(/\b(topic|vevo|official|music)\b/g, '').trim();
  const isTopicOrVevo = /\b(topic|vevo)$/.test(channelNorm);
  const artistInChannel = artistNorm
    ? channelNorm.includes(artistNorm)
    : Boolean(channelClean && queryNorm && queryNorm.includes(channelClean) && channelClean.length >= 3);

  if (artistNorm) {
    if (channelClean === artistNorm || channelNorm === `${artistNorm} topic` || channelNorm === `${artistNorm} vevo`) {
      score += 34;
    } else if (artistInChannel && isTopicOrVevo) {
      score += 26;
    } else if (AUTHORITATIVE_LABELS.some((lbl) => channelNorm.includes(lbl))) {
      score += 24;
    } else if (artistInChannel) {
      score += 10;
    } else if (isTopicOrVevo && channelClean === 'release') {
      score += 10;
    }
  } else {
    if (artistInChannel && isTopicOrVevo) score += 30;
    else if (artistInChannel) score += 24;
    else if (AUTHORITATIVE_LABELS.some((lbl) => channelNorm.includes(lbl))) score += 22;
  }

  // 3. Exact / strong title match (handles "YUNG DSA - HOOD TALK" vs "Hood Talk Yung DSA"!)
  if (titleHintNorm && titleNorm === titleHintNorm) {
    score += 14;
  } else if (titleHintNorm && titleNorm.includes(titleHintNorm)) {
    score += 8;
  } else if (queryTokens.length) {
    const matched = queryTokens.filter((tok) => titleNorm.includes(tok) || channelNorm.includes(tok)).length;
    score += (matched / queryTokens.length) * 12;
  }

  // 3b. Album-version match (helps distinguish studio album masters from singles/remixes)
  if (
    albumNorm &&
    albumNorm.length >= 4 &&
    !['audius', 'youtube', 'local'].includes(albumNorm) &&
    (titleNorm.includes(albumNorm) || descNorm.includes(albumNorm))
  ) {
    score += 8;
  }

  // 4. Gentle popularity tie-breaker only (capped at 10 — views alone never prove authenticity!)
  if (views > 0) {
    score += Math.min(10, Math.log10(views + 1) * 1.3);
  }

  // 5. Duration matching against authoritative studio track duration (when known & not a variant)
  const isVariantTitleHint = VARIANT_PENALTY_RE.test(titleHint);
  const expectedSec = !isVariantTitleHint && durationMsHint > 45000 ? durationMsHint / 1000 : 0;
  if (durationSec > 0 && expectedSec > 0) {
    const diff = Math.abs(durationSec - expectedSec);
    if (diff <= 6) score += 12;
    else if (diff <= 15) score += 6;
    else if (diff > 45) score -= 18;
  } else if (durationSec >= 90 && durationSec <= 480) {
    score += 4;
  }

  // 6. Prefer official audio / official releases over fan lyric channels
  if (/\bofficial audio\b/.test(titleLower)) {
    score += 10;
  } else if (/\bofficial lyric video\b|\bofficial music video\b|\bofficial video\b/.test(titleLower)) {
    score += 6;
  }

  if (FAN_LYRIC_RE.test(channelRaw)) {
    score -= 14;
  }

  // 7. Strongly penalize remixes, covers, acoustic, live, hardtekk, medleys unless explicitly requested
  if (VARIANT_PENALTY_RE.test(titleLower) && !VARIANT_PENALTY_RE.test(queryNorm)) {
    score -= 42;
  }

  return score;
}

export async function searchYouTubeCandidates(
  query,
  { maxResults = 15, titleHint = '', artistHint = '', albumHint = '', durationMsHint = 0 } = {}
) {
  const q = String(query || '').trim();
  if (!q) return [];
  if (!hasYouTubeKey()) {
    throw new Error('YouTube API key is not configured.');
  }

  const cacheKey = `${q.toLowerCase()}|${norm(artistHint)}|${norm(albumHint)}|${Math.round(durationMsHint / 1000)}`;
  const cache = readCache();
  const hit = cache[cacheKey];
  if (hit && Date.now() - hit.ts < YT_CACHE_TTL_MS && Array.isArray(hit.items) && hit.items.length) {
    return hit.items;
  }

  if (isSearchBackedOff()) {
    throw new Error('YouTube daily search quota reached. Try again later or use catalog playback.');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoEmbeddable', 'true');
  url.searchParams.set('maxResults', String(Math.min(20, Math.max(8, maxResults))));
  url.searchParams.set('q', q);
  url.searchParams.set('key', YT_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) {
    let msg = `YouTube API error (${res.status})`;
    try {
      const errData = await res.json();
      msg = errData?.error?.message || msg;
    } catch {}
    if (res.status === 429 || /quota/i.test(msg) || /RESOURCE_EXHAUSTED/i.test(msg)) {
      tripSearchBackoff();
    }
    throw new Error(msg);
  }

  const data = await res.json();
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  const seenIds = new Set();
  const uniqueItems = rawItems.filter((it) => {
    const vid = it?.id?.videoId;
    if (!vid || seenIds.has(vid)) return false;
    seenIds.add(vid);
    return true;
  });

  // Fetch viewCount + duration + embed status in 1 single batch call (costs only 1 quota unit!)
  const statsMap = {};
  if (uniqueItems.length > 0) {
    try {
      const ids = uniqueItems.map((it) => it.id.videoId).join(',');
      const vUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      vUrl.searchParams.set('part', 'statistics,contentDetails,status');
      vUrl.searchParams.set('id', ids);
      vUrl.searchParams.set('key', YT_API_KEY);
      const vRes = await fetch(vUrl.toString());
      if (vRes.ok) {
        const vData = await vRes.json();
        for (const v of vData?.items || []) {
          statsMap[v.id] = {
            views: Number(v.statistics?.viewCount || 0),
            durationSec: parseIsoDurationSec(v.contentDetails?.duration),
            embeddable: v.status?.embeddable !== false,
            blockedIn: Array.isArray(v.contentDetails?.regionRestriction?.blocked)
              ? v.contentDetails.regionRestriction.blocked
              : [],
          };
        }
      }
    } catch {}
  }

  const queryNorm = norm(q);
  const stopWords = new Set(['by', 'the', 'a', 'an', 'of', 'in', 'to', 'and', 'for', 'song', 'full', 'audio', 'video', 'official', 'ft', 'feat', 'lyrics']);
  const coreTokens = norm(titleHint || q)
    .split(' ')
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  const filtered = uniqueItems.filter((it) => {
    const meta = statsMap[it.id.videoId] || { durationSec: 0, embeddable: true, blockedIn: [] };
    if (meta.embeddable === false) return false;
    if (meta.blockedIn.includes('IN')) return false;
    const rawTitle = decodeHtmlEntities(it.snippet?.title || '');
    const tl = rawTitle.toLowerCase();
    if (isUnwantedNoise(tl, queryNorm, meta.durationSec)) return false;
    // Never include completely unrelated songs in the fallback list!
    if (coreTokens.length > 0) {
      const tn = norm(rawTitle);
      const ch = norm(decodeHtmlEntities(it.snippet?.channelTitle || ''));
      const matched = coreTokens.some((tok) => tn.includes(tok) || ch.includes(tok));
      if (!matched) return false;
    }
    return true;
  });

  const pool = filtered;
  const ranked = pool
    .map((it, idx) => {
      const meta = statsMap[it.id.videoId] || { views: 0, durationSec: 0 };
      return {
        videoId: it.id.videoId,
        title: decodeHtmlEntities(it.snippet?.title || 'Untitled'),
        channelTitle: decodeHtmlEntities(it.snippet?.channelTitle || ''),
        thumbnail:
          it.snippet?.thumbnails?.high?.url ||
          it.snippet?.thumbnails?.medium?.url ||
          it.snippet?.thumbnails?.default?.url ||
          '',
        views: meta.views,
        durationSec: meta.durationSec,
        score: scoreCandidate(it, {
          titleHint,
          artistHint,
          albumHint,
          rawQuery: q,
          durationMsHint,
          originalRank: idx,
          total: pool.length,
          views: meta.views,
          durationSec: meta.durationSec,
        }),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  cache[cacheKey] = { ts: Date.now(), items: ranked };
  writeCache(cache);
  return ranked;
}

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export function ytCandidateToTrack(item, sectionLabel = 'YouTube') {
  const durMs = item?.durationSec > 0 ? item.durationSec * 1000 : 180000;
  return {
    id: `yt_${item.videoId}`,
    videoId: item.videoId,
    name: decodeHtmlEntities(item.title || 'Untitled'),
    artists: [{ name: decodeHtmlEntities(item.channelTitle || 'YouTube') }],
    album: {
      name: sectionLabel,
      images: [{ url: item.thumbnail || '' }],
    },
    duration_ms: durMs,
    full_duration_ms: durMs,
    source: 'youtube',
  };
}

/**
 * Fetches trending music videos using videos.list?chart=mostPopular (ONLY 1 quota unit!).
 */
export async function fetchYouTubeTrendingMusic(regionCode = 'IN', maxResults = 18) {
  if (!hasYouTubeKey()) return [];
  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet,contentDetails,status,statistics');
  url.searchParams.set('chart', 'mostPopular');
  url.searchParams.set('videoCategoryId', '10'); // Music
  url.searchParams.set('regionCode', regionCode);
  url.searchParams.set('maxResults', String(Math.min(30, Math.max(8, maxResults))));
  url.searchParams.set('key', YT_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) return [];
  const data = await res.json();
  const items = Array.isArray(data?.items) ? data.items : [];

  return items
    .map((v) => {
      const durationSec = parseIsoDurationSec(v?.contentDetails?.duration);
      const embeddable = v?.status?.embeddable !== false;
      const blockedIn = Array.isArray(v?.contentDetails?.regionRestriction?.blocked)
        ? v.contentDetails.regionRestriction.blocked
        : [];
      const rawTitle = decodeHtmlEntities(v?.snippet?.title || '');
      if (!v?.id || !embeddable || blockedIn.includes('IN')) return null;
      if (isUnwantedNoise(rawTitle.toLowerCase(), '', durationSec)) return null;
      return {
        videoId: v.id,
        title: rawTitle || 'Untitled',
        channelTitle: decodeHtmlEntities(v?.snippet?.channelTitle || ''),
        thumbnail:
          v?.snippet?.thumbnails?.maxres?.url ||
          v?.snippet?.thumbnails?.high?.url ||
          v?.snippet?.thumbnails?.medium?.url ||
          v?.snippet?.thumbnails?.default?.url ||
          '',
        views: Number(v?.statistics?.viewCount || 0),
        durationSec,
      };
    })
    .filter(Boolean)
    .slice(0, 14);
}

/**
 * Loads Home YouTube trending shelves using ONLY videos.list?chart=mostPopular
 * (0 search_list quota! Conserves your 100/day search_list cap strictly for user searches & playback).
 * Cached 12 hours in localStorage; serves stale cache if refresh fails.
 */
export async function fetchYouTubeHomeShelves() {
  if (!hasYouTubeKey()) return { shelves: [], quickPicks: [], quotaLimited: false };

  let stale = null;
  try {
    const raw = JSON.parse(localStorage.getItem(YT_HOME_CACHE_KEY) || 'null');
    if (raw && Array.isArray(raw.shelves) && raw.shelves.length > 0) {
      if (Date.now() - raw.ts < YT_HOME_TTL_MS) {
        return { shelves: raw.shelves, quickPicks: raw.quickPicks || [], quotaLimited: false };
      }
      stale = { shelves: raw.shelves, quickPicks: raw.quickPicks || [], quotaLimited: false };
    }
  } catch {}

  const [inRes, usRes] = await Promise.allSettled([
    fetchYouTubeTrendingMusic('IN', 24),
    fetchYouTubeTrendingMusic('US', 18),
  ]);

  const seenGlobal = new Set();
  const makeShelf = (id, title, subtitle, searchQuery, items) => {
    const out = [];
    for (const it of items || []) {
      if (!it?.videoId || seenGlobal.has(it.videoId)) continue;
      seenGlobal.add(it.videoId);
      out.push(ytCandidateToTrack(it, title));
    }
    return { id, title, subtitle, searchQuery, tracks: out };
  };

  const inItems = inRes.status === 'fulfilled' ? inRes.value : [];
  const usItems = usRes.status === 'fulfilled' ? usRes.value : [];

  const shelves = [
    makeShelf(
      'yt-trending-north',
      'Trending Now',
      'Top music videos right now',
      'trending hindi punjabi songs',
      inItems
    ),
    makeShelf(
      'yt-global-hits',
      'Global Hits',
      'Popular worldwide',
      'latest pop hits official video',
      usItems
    ),
  ].filter((s) => s.tracks.length >= 2);

  if (shelves.length === 0) {
    if (stale) return stale;
    return { shelves: [], quickPicks: [], quotaLimited: true };
  }

  const quickPicks = [];
  const seenQp = new Set();
  for (let i = 0; i < 10; i++) {
    for (const s of shelves) {
      const t = s.tracks[i];
      if (t && !seenQp.has(t.id) && quickPicks.length < 16) {
        seenQp.add(t.id);
        quickPicks.push(t);
      }
    }
  }

  try {
    localStorage.setItem(
      YT_HOME_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), shelves, quickPicks })
    );
  } catch {}

  return { shelves, quickPicks, quotaLimited: false };
}

/**
 * On-demand single-language shelf loader (cached 6h per language in localStorage).
 * Only hits search.list when a user explicitly taps an extra chip like Telugu or Pop.
 */
export async function fetchYouTubeLanguageShelf(langKey, query, title) {
  if (!hasYouTubeKey() || !langKey || !query) return null;
  try {
    const all = JSON.parse(localStorage.getItem(YT_LANG_CACHE_KEY) || '{}');
    const hit = all[langKey];
    if (hit && Date.now() - hit.ts < YT_CACHE_TTL_MS && hit.shelf?.tracks?.length) {
      return hit.shelf;
    }
  } catch {}

  const items = await searchYouTubeCandidates(query, { maxResults: 14 });
  if (!items.length) return null;
  const shelf = {
    id: `yt-lang-${langKey}`,
    title,
    subtitle: 'Curated picks',
    searchQuery: query,
    tracks: items.map((it) => ytCandidateToTrack(it, title)),
  };

  try {
    const all = JSON.parse(localStorage.getItem(YT_LANG_CACHE_KEY) || '{}');
    all[langKey] = { ts: Date.now(), shelf };
    localStorage.setItem(YT_LANG_CACHE_KEY, JSON.stringify(all));
  } catch {}

  return shelf;
}

/**
 * Parses a YouTube / YouTube Music playlist URL or raw playlist ID (PL..., OLAK5uy_..., RDCLAK5uy_...).
 */
export function parseYouTubePlaylistId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  try {
    if (raw.includes('http://') || raw.includes('https://') || raw.includes('list=')) {
      const u = new URL(raw.startsWith('http') ? raw : `https://youtube.com/playlist?${raw.replace(/^\?/, '')}`);
      const list = u.searchParams.get('list');
      if (list && /^[A-Za-z0-9_-]{10,80}$/.test(list)) return list;
    }
  } catch {}
  if (/^[A-Za-z0-9_-]{10,80}$/.test(raw)) return raw;
  return '';
}

/**
 * Imports up to 50 tracks from a public YouTube / YouTube Music playlist using:
 *   - playlists.list (1 general unit)
 *   - playlistItems.list (1 general unit per 50 tracks)
 *   - videos.list (1 general unit batched for durations & embeddability)
 * Uses 0 search_list quota! Cached 12 hours in localStorage.
 */
export async function fetchYouTubePlaylistTracks(playlistIdOrUrl, { maxItems = 50 } = {}) {
  const playlistId = parseYouTubePlaylistId(playlistIdOrUrl);
  if (!playlistId) {
    throw new Error('Paste a valid YouTube / YouTube Music playlist link or playlist ID.');
  }
  if (!hasYouTubeKey()) {
    throw new Error('YouTube API key is not configured.');
  }

  try {
    const all = JSON.parse(localStorage.getItem(YT_PLAYLIST_CACHE_KEY) || '{}');
    const hit = all[playlistId];
    if (hit && Date.now() - hit.ts < YT_HOME_TTL_MS && hit.data?.tracks?.length) {
      return hit.data;
    }
  } catch {}

  const limit = Math.min(50, Math.max(1, maxItems));
  const metaUrl = new URL('https://www.googleapis.com/youtube/v3/playlists');
  metaUrl.searchParams.set('part', 'snippet');
  metaUrl.searchParams.set('id', playlistId);
  metaUrl.searchParams.set('key', YT_API_KEY);

  const itemsUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
  itemsUrl.searchParams.set('part', 'snippet,contentDetails');
  itemsUrl.searchParams.set('playlistId', playlistId);
  itemsUrl.searchParams.set('maxResults', String(limit));
  itemsUrl.searchParams.set('key', YT_API_KEY);

  const [metaRes, itemsRes] = await Promise.all([fetch(metaUrl.toString()), fetch(itemsUrl.toString())]);
  if (!itemsRes.ok) {
    let msg = `Could not load playlist (${itemsRes.status})`;
    try {
      const err = await itemsRes.json();
      msg = err?.error?.message || msg;
    } catch {}
    throw new Error(msg);
  }

  const metaJson = metaRes.ok ? await metaRes.json().catch(() => ({})) : {};
  const plSnippet = metaJson?.items?.[0]?.snippet || {};
  const playlistTitle = decodeHtmlEntities(plSnippet.title || 'YouTube Playlist');
  const playlistThumb =
    plSnippet.thumbnails?.maxres?.url ||
    plSnippet.thumbnails?.high?.url ||
    plSnippet.thumbnails?.medium?.url ||
    plSnippet.thumbnails?.default?.url ||
    '';

  const itemsJson = await itemsRes.json();
  const rawEntries = (itemsJson?.items || [])
    .map((it) => {
      const videoId = it?.contentDetails?.videoId || it?.snippet?.resourceId?.videoId || '';
      const rawTitle = decodeHtmlEntities(it?.snippet?.title || '');
      if (!videoId || rawTitle === 'Deleted video' || rawTitle === 'Private video') return null;
      return {
        videoId,
        title: rawTitle || 'Untitled',
        channelTitle: decodeHtmlEntities(
          it?.snippet?.videoOwnerChannelTitle || it?.snippet?.channelTitle || 'YouTube'
        ),
        thumbnail:
          it?.snippet?.thumbnails?.maxres?.url ||
          it?.snippet?.thumbnails?.high?.url ||
          it?.snippet?.thumbnails?.medium?.url ||
          it?.snippet?.thumbnails?.default?.url ||
          playlistThumb,
      };
    })
    .filter(Boolean);

  if (!rawEntries.length) {
    throw new Error('No playable videos found in that playlist (check if it is public).');
  }

  // Single batched videos.list call (1 general quota unit) for durations + embeddable filter
  const metaMap = {};
  try {
    const ids = rawEntries.map((e) => e.videoId).join(',');
    const vUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    vUrl.searchParams.set('part', 'contentDetails,status');
    vUrl.searchParams.set('id', ids);
    vUrl.searchParams.set('key', YT_API_KEY);
    const vRes = await fetch(vUrl.toString());
    if (vRes.ok) {
      const vData = await vRes.json();
      for (const v of vData?.items || []) {
        metaMap[v.id] = {
          durationSec: parseIsoDurationSec(v?.contentDetails?.duration),
          embeddable: v?.status?.embeddable !== false,
          blockedIn: Array.isArray(v?.contentDetails?.regionRestriction?.blocked)
            ? v.contentDetails.regionRestriction.blocked
            : [],
        };
      }
    }
  } catch {}

  const seen = new Set();
  const tracks = [];
  for (const entry of rawEntries) {
    if (seen.has(entry.videoId)) continue;
    seen.add(entry.videoId);
    const m = metaMap[entry.videoId];
    if (m && (m.embeddable === false || m.blockedIn.includes('IN'))) continue;
    tracks.push(
      ytCandidateToTrack(
        {
          ...entry,
          durationSec: m?.durationSec || 0,
        },
        playlistTitle
      )
    );
  }

  if (!tracks.length) {
    throw new Error('All videos in that playlist are unavailable or disable embedding.');
  }

  const result = {
    playlist: {
      id: playlistId,
      title: playlistTitle,
      channelTitle: decodeHtmlEntities(plSnippet.channelTitle || ''),
      thumbnail: playlistThumb || tracks[0]?.album?.images?.[0]?.url || '',
    },
    tracks,
  };

  try {
    const all = JSON.parse(localStorage.getItem(YT_PLAYLIST_CACHE_KEY) || '{}');
    all[playlistId] = { ts: Date.now(), data: result };
    localStorage.setItem(YT_PLAYLIST_CACHE_KEY, JSON.stringify(all));
  } catch {}

  return result;
}
