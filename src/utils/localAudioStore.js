// Browser IndexedDB storage for local uploaded audio files & cover art
// so local playlists survive page refreshes completely offline.

import { FALLBACK_COVER } from '../Spotify/Spotify';

const DB_NAME = 'vs_local_audio_db';
const DB_VERSION = 1;
const STORE = 'tracks';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('playlistId', 'playlistId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

function getAllByPlaylist(db, playlistId) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const idx = tx.objectStore(STORE).index('playlistId');
    const req = idx.getAll(playlistId);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalPlaylistTracks(playlistId, tracks, { replace = false } = {}) {
  if (!playlistId || !tracks?.length) return;
  try {
    const db = await openDb();
    const existing = await getAllByPlaylist(db, playlistId);

    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);

    if (replace) {
      for (const rec of existing) {
        store.delete(rec.id);
      }
    }

    const existingKeys = new Set(
      replace
        ? []
        : existing.map(
            (r) => `${(r.name || '').toLowerCase()}|${(r.artist || '').toLowerCase()}|${Math.round((r.duration_ms || 0) / 1000)}`
          )
    );
    let nextOrder = replace
      ? 0
      : existing.reduce((max, r) => Math.max(max, (r.order ?? -1) + 1), 0);

    for (const t of tracks) {
      if (!t?._file) continue;
      const dedupeKey = `${(t.name || '').toLowerCase()}|${(t.artists?.[0]?.name || '').toLowerCase()}|${Math.round(
        (t.duration_ms || 0) / 1000
      )}`;
      if (!replace && existingKeys.has(dedupeKey)) continue;
      existingKeys.add(dedupeKey);

      store.put({
        id: t.id,
        playlistId,
        name: t.name,
        artist: t.artists?.[0]?.name || 'Local File',
        album: t.album?.name || '',
        genre: t.genre || 'Local',
        duration_ms: t.duration_ms || 0,
        full_duration_ms: t.full_duration_ms || t.duration_ms || 0,
        order: nextOrder,
        audioBlob: t._file,
        coverBlob: t._coverBlob || null,
        fileName: t._file.name || t.name,
        fileSize: t._file.size || 0,
        savedAt: Date.now(),
      });
      nextOrder += 1;
    }

    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Gracefully skip persistence if quota exceeded or private browsing blocks IndexedDB
  }
}

export async function loadAllLocalTracksByPlaylist() {
  try {
    const db = await openDb();
    const records = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });

    const grouped = new Map();
    for (const rec of records) {
      if (!rec?.audioBlob || !rec.playlistId) continue;
      const audioUrl = URL.createObjectURL(rec.audioBlob);
      const coverUrl = rec.coverBlob ? URL.createObjectURL(rec.coverBlob) : FALLBACK_COVER;
      const track = {
        id: rec.id,
        name: rec.name || rec.fileName || 'Untitled Track',
        artists: [{ id: 'local_artist', name: rec.artist || 'Local File' }],
        album: {
          id: 'local_album',
          name: rec.album || 'Local',
          release_date: '',
          images: [{ url: coverUrl }],
        },
        duration_ms: rec.duration_ms || 0,
        full_duration_ms: rec.full_duration_ms || rec.duration_ms || 0,
        preview_url: audioUrl,
        external_url: '',
        genre: rec.genre || 'Local',
        source: 'local',
        _order: rec.order ?? 0,
      };
      if (!grouped.has(rec.playlistId)) grouped.set(rec.playlistId, []);
      grouped.get(rec.playlistId).push(track);
    }

    for (const list of grouped.values()) {
      list.sort((a, b) => (a._order ?? 0) - (b._order ?? 0));
      for (const t of list) delete t._order;
    }

    return grouped;
  } catch {
    return new Map();
  }
}

export async function deleteLocalTrackFromStore(trackId) {
  if (!trackId) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(trackId);
  } catch {
    // ignore
  }
}

export async function deleteLocalPlaylistFromStore(playlistId) {
  if (!playlistId) return;
  try {
    const db = await openDb();
    const existing = await getAllByPlaylist(db, playlistId);
    if (!existing.length) return;
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const rec of existing) {
      store.delete(rec.id);
    }
  } catch {
    // ignore
  }
}

export async function updateLocalOrderInStore(playlistId, orderedIds) {
  if (!playlistId || !orderedIds?.length) return;
  try {
    const db = await openDb();
    const existing = await getAllByPlaylist(db, playlistId);
    if (!existing.length) return;
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const rec of existing) {
      if (orderMap.has(rec.id)) {
        rec.order = orderMap.get(rec.id);
        store.put(rec);
      }
    }
  } catch {
    // ignore
  }
}
