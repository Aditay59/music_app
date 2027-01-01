// Permanent IndexedDB canonical track -> YouTube videoId store.
// Valid mappings NEVER expire on an arbitrary 30-day timer.
// Entries are only invalidated/revalidated when actual playback fails (Error 100/101/150).

import { markSharedVideoFailed } from './sharedVideoCache';

const DB_NAME = 'vs_canonical_video_db';
const DB_VERSION = 1;
const STORE_NAME = 'mappings';
const MIGRATED_FLAG = 'vs_canonical_migrated_v1';

let dbPromise = null;
const memoryFallback = new Map();

export function normKeyPart(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\(\[][^\)\]]*(feat\.?|ft\.?|official|video|audio|lyric|lyrical|remix|single|ep|deluxe|version|hd|4k)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*-\s*(single|ep|official.*)$/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCanonicalTrackKey(title, artist = '') {
  const t = normKeyPart(title);
  const a = normKeyPart(String(artist || '').split(/[,&]| feat\.?| ft\.?/i)[0]);
  if (!t) return '';
  return `${t}|${a}`;
}

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'trackKey' });
          store.createIndex('videoId', 'videoId', { unique: false });
          store.createIndex('availabilityStatus', 'availabilityStatus', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function getCanonicalVideo(trackKey) {
  if (!trackKey) return null;
  if (memoryFallback.has(trackKey)) {
    const mem = memoryFallback.get(trackKey);
    return mem?.availabilityStatus === 'blocked' ? null : mem;
  }

  const db = await openDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(trackKey);
      req.onsuccess = () => {
        const rec = req.result || null;
        if (rec) memoryFallback.set(trackKey, rec);
        resolve(rec && rec.availabilityStatus !== 'blocked' ? rec : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCanonicalVideo({
  trackKey,
  videoId,
  title = '',
  artist = '',
  channel = '',
  duration = 0,
  provider = 'youtube-data',
  verificationStatus = 'verified',
  region = 'IN',
  availabilityStatus = 'embeddable',
}) {
  if (!trackKey || !videoId) return null;
  const record = {
    trackKey,
    videoId: String(videoId),
    title: String(title || ''),
    artist: String(artist || ''),
    channel: String(channel || ''),
    duration: Math.max(0, Math.round(Number(duration) || 0)),
    provider: String(provider || 'youtube-data'),
    verificationStatus,
    lastVerified: new Date().toISOString(),
    region,
    availabilityStatus,
  };
  memoryFallback.set(trackKey, record);

  const db = await openDb();
  if (!db) return record;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => resolve(record);
    } catch {
      resolve(record);
    }
  });
}

/**
 * Called ONLY when the official YouTube IFrame Player reports a true permanent failure
 * (Error 100/101/150 — NOT raw IPv4 Error 153!). Allows automatic revalidation on next play.
 */
export async function markCanonicalVideoFailed(trackKey, failedVideoId = '', reason = 'embed-blocked') {
  if (!trackKey) return;
  const existing = await getCanonicalVideo(trackKey);
  if (!existing) return;
  if (failedVideoId && existing.videoId !== failedVideoId) return;

  await saveCanonicalVideo({
    ...existing,
    verificationStatus: 'failed',
    availabilityStatus: 'blocked',
    region: existing.region || 'IN',
    lastVerified: new Date().toISOString(),
    provider: existing.provider,
  });
  memoryFallback.set(trackKey, {
    ...existing,
    verificationStatus: 'failed',
    availabilityStatus: 'blocked',
    failureReason: reason,
  });
  markSharedVideoFailed(trackKey, existing.videoId, reason).catch(() => {});
}

export async function getCanonicalStats() {
  const db = await openDb();
  if (!db) return { total: memoryFallback.size };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve({ total: Number(req.result) || 0 });
      req.onerror = () => resolve({ total: memoryFallback.size });
    } catch {
      resolve({ total: memoryFallback.size });
    }
  });
}

/**
 * One-time migration from older localStorage caches (vs_yt_candidates_v6 & vs_yt_album_map_v1)
 * so every previously matched track becomes PERMANENT with zero extra API calls!
 */
export async function migrateLegacyCachesToIndexedDb() {
  if (typeof localStorage === 'undefined') return 0;
  try {
    if (localStorage.getItem(MIGRATED_FLAG) === '1') return 0;
  } catch {
    return 0;
  }

  let migrated = 0;
  try {
    const legacySongs = JSON.parse(localStorage.getItem('vs_yt_candidates_v6') || '{}');
    for (const [k, entry] of Object.entries(legacySongs || {})) {
      const top = entry?.items?.[0];
      if (!top?.videoId) continue;
      let trackKey = '';
      if (k.startsWith('song:')) {
        trackKey = k.slice(5);
      } else {
        const parts = k.split('|');
        trackKey = buildCanonicalTrackKey(parts[0] || top.title, parts[1] || top.channelTitle);
      }
      if (!trackKey) continue;
      await saveCanonicalVideo({
        trackKey,
        videoId: top.videoId,
        title: top.title,
        artist: top.channelTitle || '',
        channel: top.channelTitle || '',
        duration: top.durationSec || 0,
        provider: 'youtube-data-legacy',
        verificationStatus: 'unverified',
        availabilityStatus: 'embeddable',
      });
      migrated += 1;
    }

    const legacyAlbums = JSON.parse(localStorage.getItem('vs_yt_album_map_v1') || '{}');
    for (const albumEntry of Object.values(legacyAlbums || {})) {
      for (const c of Object.values(albumEntry?.map || {})) {
        if (!c?.videoId) continue;
        const trackKey = buildCanonicalTrackKey(c.title, c.channelTitle);
        if (!trackKey) continue;
        await saveCanonicalVideo({
          trackKey,
          videoId: c.videoId,
          title: c.title,
          artist: c.channelTitle || '',
          channel: c.channelTitle || '',
          duration: c.durationSec || 0,
          provider: 'youtube-playlist-legacy',
          verificationStatus: 'verified',
          availabilityStatus: 'embeddable',
        });
        migrated += 1;
      }
    }

    localStorage.setItem(MIGRATED_FLAG, '1');
  } catch {}
  return migrated;
}
