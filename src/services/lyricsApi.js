// Free, zero-key synced lyrics powered by LRCLIB (https://lrclib.net)
// Uses duration-weighted candidate scoring, Unicode-safe chorus block detection,
// and smart 30s preview entry candidates (Chorus 1 / Chorus 2 / Hook).

const LRCLIB_BASE = '/api/tunebox/lrclib';

const LRCLIB_HEADERS = {
  'Lrclib-Client': 'VibeStream v1.0 (https://github.com/Aditay59/music_app)',
};

const cache = new Map();

export function parseLRC(lrcText) {
  if (!lrcText || typeof lrcText !== 'string') return [];
  const lines = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lrcText.split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(timeRegex)];
    if (!matches.length) continue;
    const text = rawLine.replace(timeRegex, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const fracRaw = m[3] || '0';
      const frac = Number(fracRaw) / Math.pow(10, fracRaw.length);
      lines.push({
        time: mins * 60 + secs + frac,
        text,
      });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

function cleanTrackTitle(title = '') {
  return title
    .replace(/\(feat\.[^)]*\)/gi, '')
    .replace(/\(ft\.[^)]*\)/gi, '')
    .replace(/\(with [^)]*\)/gi, '')
    .replace(/\(from [^)]*\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s*-\s*(remaster(ed)?|single version|radio edit|bonus track|original motion picture.*).*/gi, '')
    .trim();
}

function cleanPrimaryArtist(artist = '') {
  return artist
    .split(/\s*(?:,|&|feat\.?|ft\.?|x)\s+/i)[0]
    .trim();
}

function normalizeLine(s = '') {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const VARIANT_RE = /\b(slowed|reverb|sped up|nightcore|live|acoustic|remix|karaoke|instrumental|cover|8d|lofi)\b/i;

function scoreCandidate(candidate, { trackName, primaryArtist, fullDurSec }) {
  if (!candidate) return -9999;
  let score = 0;

  if (candidate.syncedLyrics) score += 45;
  else if (candidate.plainLyrics) score += 10;
  else if (candidate.instrumental) score += 5;
  else return -9999;

  const cTitle = normalizeLine(candidate.trackName || candidate.name || '');
  const qTitle = normalizeLine(trackName);
  if (cTitle && qTitle) {
    if (cTitle === qTitle) score += 35;
    else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) score += 18;
  }

  const cArtist = normalizeLine(candidate.artistName || '');
  const qArtist = normalizeLine(primaryArtist);
  if (cArtist && qArtist) {
    if (cArtist === qArtist || cArtist.includes(qArtist)) score += 20;
    else if (qArtist.includes(cArtist)) score += 10;
  }

  // Duration matching is the single strongest signal for accurate timestamps!
  const cDur = Number(candidate.duration) || 0;
  if (fullDurSec > 40 && cDur > 0) {
    const diff = Math.abs(cDur - fullDurSec);
    if (diff <= 2) score += 40;
    else if (diff <= 5) score += 28;
    else if (diff <= 10) score += 12;
    else if (diff <= 20) score -= 5;
    else score -= Math.min(50, diff * 0.8);
  }

  // Avoid matching slowed/live/remix lyrics when the track isn't one
  const wantVariant = VARIANT_RE.test(trackName);
  const isVariant = VARIANT_RE.test(candidate.trackName || candidate.name || '');
  if (!wantVariant && isVariant) score -= 45;

  return score;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: LRCLIB_HEADERS });
  if (!res.ok) return null;
  return res.json();
}

export async function fetchLyrics(track) {
  if (!track?.name) return { synced: [], plain: '', instrumental: false };
  const cacheKey = track.id;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const trackName = cleanTrackTitle(track.name);
  const fullArtist = track.artists?.[0]?.name || '';
  const primaryArtist = cleanPrimaryArtist(fullArtist);
  const albumName = (track.album?.name || '').replace(/\(original motion picture.*\)/i, '').trim();
  const fullDurSec = Math.round((track.full_duration_ms || track.duration_ms || 0) / 1000);

  let record = null;

  // 1. Exact lookup first (checks studio duration!)
  try {
    const params = new URLSearchParams({
      track_name: trackName,
      artist_name: primaryArtist || fullArtist,
    });
    if (albumName && albumName !== 'Single') params.set('album_name', albumName);
    if (fullDurSec > 40) params.set('duration', String(fullDurSec));
    const exact = await fetchJson(`${LRCLIB_BASE}/get?${params.toString()}`);
    if (exact?.syncedLyrics) {
      const durDiff = fullDurSec > 40 && exact.duration ? Math.abs(exact.duration - fullDurSec) : 0;
      if (durDiff <= 6) record = exact;
    }
  } catch {
    // fall through to scored search
  }

  // 2. Duration-weighted fuzzy search fallback (tries primary artist + title-only if needed)
  if (!record) {
    const queries = [
      `${trackName} ${primaryArtist}`.trim(),
      trackName.trim(),
    ].filter(Boolean);

    const seenIds = new Set();
    const candidates = [];

    for (const q of queries) {
      try {
        const list = await fetchJson(`${LRCLIB_BASE}/search?q=${encodeURIComponent(q)}`);
        if (Array.isArray(list)) {
          for (const item of list) {
            const k = item.id || `${item.trackName}|${item.artistName}|${item.duration}`;
            if (!seenIds.has(k)) {
              seenIds.add(k);
              candidates.push(item);
            }
          }
        }
        // Stop early if we already found a strong duration-matched synced lyric
        const bestSoFar = candidates.reduce(
          (best, c) => Math.max(best, scoreCandidate(c, { trackName, primaryArtist, fullDurSec })),
          -9999
        );
        if (bestSoFar >= 115) break;
      } catch {
        // continue
      }
    }

    if (candidates.length > 0) {
      candidates.sort(
        (a, b) =>
          scoreCandidate(b, { trackName, primaryArtist, fullDurSec }) -
          scoreCandidate(a, { trackName, primaryArtist, fullDurSec })
      );
      record = candidates[0];
    }
  }

  const result = {
    synced: parseLRC(record?.syncedLyrics || ''),
    plain: record?.plainLyrics || '',
    instrumental: !!record?.instrumental,
  };

  cache.set(cacheKey, result);
  return result;
}

/**
 * Multi-line Unicode-safe chorus block detector for 30s preview clips.
 * Returns ranked candidate start offsets (e.g. Chorus 1, Chorus 2, Hook) so the
 * auto-guess is far more accurate AND users can 1-tap snap between choruses!
 */
export function detectChorusCandidates(syncedLines, fullDurationSec = 180) {
  if (!Array.isArray(syncedLines) || syncedLines.length < 4) {
    return [{ label: 'Start', time: 0 }];
  }

  const norm = syncedLines.map((l) => normalizeLine(l.text));
  const counts = new Map();
  for (const key of norm) {
    if (key.length < 4) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  // Score each line by repeated 2-3 line chorus density (handles Hindi/Punjabi/English/CJK!)
  const minTime = Math.min(12, fullDurationSec * 0.08);
  const maxTime = Math.max(95, fullDurationSec * 0.75);
  const scored = [];

  for (let i = 0; i < syncedLines.length; i += 1) {
    const t = syncedLines[i].time;
    if (t < minTime || t > maxTime) continue;

    let blockScore = 0;
    let repeatedInBlock = 0;
    for (let j = 0; j < 4 && i + j < syncedLines.length; j += 1) {
      const key = norm[i + j];
      const f = counts.get(key) || 0;
      if (f >= 2) {
        repeatedInBlock += 1;
        blockScore += f * (j === 0 ? 12 : 8);
      }
    }

    // Bonus for exact 2-line hook bigram repetition
    if (i + 1 < syncedLines.length && norm[i].length >= 4 && norm[i + 1].length >= 4) {
      const pair = `${norm[i]}||${norm[i + 1]}`;
      let pairHits = 0;
      for (let k = 0; k < syncedLines.length - 1; k += 1) {
        if (`${norm[k]}||${norm[k + 1]}` === pair) pairHits += 1;
      }
      if (pairHits >= 2) blockScore += pairHits * 22;
    }

    if (repeatedInBlock >= 2) {
      // Slight preference for classic preview zone (~20%–55% into the track)
      const ratio = fullDurationSec > 0 ? t / fullDurationSec : 0.35;
      const zoneBonus = ratio >= 0.18 && ratio <= 0.55 ? 18 : 0;
      scored.push({
        index: i,
        time: Math.max(0, t - 0.25),
        score: blockScore + zoneBonus,
      });
    }
  }

  // Deduplicate nearby starts (within 18 seconds) keeping highest-scoring entry of each chorus section
  scored.sort((a, b) => b.score - a.score);
  const picks = [];
  for (const s of scored) {
    if (picks.every((p) => Math.abs(p.time - s.time) >= 18)) {
      picks.push(s);
      if (picks.length >= 3) break;
    }
  }

  if (picks.length > 0) {
    // Keep highest-scored chorus first for default auto-offset, label cleanly chronologically
    const best = picks[0];
    const ordered = [...picks].sort((a, b) => a.time - b.time);
    const labeled = ordered.map((p, idx) => ({
      label: idx === 0 ? 'Chorus 1' : idx === 1 ? 'Chorus 2' : 'Hook 3',
      time: Math.round(p.time * 10) / 10,
      isBest: p.time === best.time,
    }));
    // Put best guess first in default fallback via helper
    return labeled;
  }

  // Fallback when lyrics have no repeats: ~30% into the song (typical chorus entry)
  const target = fullDurationSec * 0.3;
  const closest = syncedLines.reduce((acc, cur) =>
    Math.abs(cur.time - target) < Math.abs(acc.time - target) ? cur : acc
  );
  return [{ label: 'Auto', time: Math.max(0, closest?.time || 0), isBest: true }];
}

export function detectChorusOffset(syncedLines, fullDurationSec = 180) {
  const candidates = detectChorusCandidates(syncedLines, fullDurationSec);
  const best = candidates.find((c) => c.isBest) || candidates[0];
  return best?.time || 0;
}
