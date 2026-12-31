// Free, zero-key, CORS-open synced lyrics powered by LRCLIB (https://lrclib.net)

const LRCLIB_BASE = '/api/lrclib';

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
    .replace(/\(with [^)]*\)/gi, '')
    .replace(/\(from [^)]*\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s*-\s*(remaster(ed)?|single version|radio edit|bonus track).*/gi, '')
    .trim();
}

export async function fetchLyrics(track) {
  if (!track?.name) return { synced: [], plain: '', instrumental: false };
  const cacheKey = track.id;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const trackName = cleanTrackTitle(track.name);
  const artistName = track.artists?.[0]?.name || '';
  const albumName = track.album?.name || '';
  const fullDurSec = Math.round((track.full_duration_ms || track.duration_ms || 0) / 1000);

  let record = null;

  // 1. Try exact lookup first
  try {
    const params = new URLSearchParams({
      track_name: trackName,
      artist_name: artistName,
    });
    if (albumName && albumName !== 'Single') params.set('album_name', albumName);
    if (fullDurSec > 40) params.set('duration', String(fullDurSec));

    const res = await fetch(`${LRCLIB_BASE}/api/get?${params.toString()}`, {
      headers: LRCLIB_HEADERS,
    });
    if (res.ok) record = await res.json();
  } catch {
    // fall through to search
  }

  // 2. Fallback to fuzzy search if exact match wasn't found
  if (!record || (!record.syncedLyrics && !record.plainLyrics && !record.instrumental)) {
    try {
      const q = `${trackName} ${artistName}`.trim();
      const res = await fetch(
        `${LRCLIB_BASE}/api/search?q=${encodeURIComponent(q)}`,
        { headers: LRCLIB_HEADERS }
      );
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          record = list.find((r) => r.syncedLyrics) || list.find((r) => r.plainLyrics) || list[0];
        }
      }
    } catch {
      // ignore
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
 * Lightweight (<0.2ms) chorus/hook detector for 30s preview clips.
 * Finds the most-repeated lyric line between the intro and ~65% of the track
 * — where record labels almost always slice the 30-second preview clip.
 */
export function detectChorusOffset(syncedLines, fullDurationSec = 180) {
  if (!Array.isArray(syncedLines) || syncedLines.length < 4) return 0;

  const normalize = (s) =>
    s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();

  const counts = new Map();
  for (const line of syncedLines) {
    const key = normalize(line.text);
    if (key.length < 8) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  // Pick the first occurrence of the strongest repeated hook inside a realistic preview window
  const minTime = Math.min(20, fullDurationSec * 0.1);
  const maxTime = Math.max(90, fullDurationSec * 0.65);

  let bestLine = null;
  let bestScore = 0;

  for (const line of syncedLines) {
    if (line.time < minTime || line.time > maxTime) continue;
    const key = normalize(line.text);
    const freq = counts.get(key) || 0;
    if (freq < 2) continue;
    // Slight preference for hooks appearing earlier (first chorus) with higher repeat counts
    const score = freq * 10 - line.time * 0.04;
    if (score > bestScore) {
      bestScore = score;
      bestLine = line;
    }
  }

  if (bestLine) return Math.max(0, bestLine.time - 0.3);

  // Fallback: around 28% into the song (typical verse→chorus entry)
  const target = fullDurationSec * 0.28;
  const closest = syncedLines.reduce((acc, cur) =>
    Math.abs(cur.time - target) < Math.abs(acc.time - target) ? cur : acc
  );
  return Math.max(0, closest?.time || 0);
}
