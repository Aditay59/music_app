import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { STARTER_PLAYLIST_DEFS, searchITunesTracks } from '../services/itunesApi';
import {
  deleteLocalPlaylistFromStore,
  deleteLocalTrackFromStore,
  loadAllLocalTracksByPlaylist,
  saveLocalPlaylistTracks,
  updateLocalOrderInStore,
} from '../utils/localAudioStore';

const LocalLibraryContext = createContext(null);

const KEYS = {
  liked: 'vs_local_liked_v1',
  playlists: 'vs_local_playlists_v1',
  recent: 'vs_local_recent_v1',
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const LocalLibraryProvider = ({ children }) => {
  const [likedTracks, setLikedTracks] = useState(() => readJson(KEYS.liked, []));
  const [playlists, setPlaylists] = useState(() => readJson(KEYS.playlists, []));
  const [recentTracks, setRecentTracks] = useState(() => readJson(KEYS.recent, []));
  const [seeding, setSeeding] = useState(false);
  const [localHydrated, setLocalHydrated] = useState(false);

  // Persist changes to localStorage (skip temporary blob: local file tracks)
  useEffect(() => {
    const persistable = likedTracks.filter((t) => t.source !== 'local');
    localStorage.setItem(KEYS.liked, JSON.stringify(persistable));
  }, [likedTracks]);

  useEffect(() => {
    const persistable = playlists.map((p) => {
      const safeTracks = (p.tracks || []).filter((t) => t.source !== 'local');
      const safeImages = (p.images || []).filter(
        (img) => img?.url && !String(img.url).startsWith('blob:')
      );
      return {
        ...p,
        tracks: safeTracks,
        images: safeImages,
      };
    });
    localStorage.setItem(KEYS.playlists, JSON.stringify(persistable));
  }, [playlists]);

  useEffect(() => {
    const persistable = recentTracks.filter((t) => t.source !== 'local');
    localStorage.setItem(KEYS.recent, JSON.stringify(persistable));
  }, [recentTracks]);

  // Seed 4 real playable curated starter playlists from iTunes once if library is empty
  const seedStarterPlaylists = useCallback(async () => {
    setSeeding(true);
    try {
      const results = await Promise.allSettled(
        STARTER_PLAYLIST_DEFS.map(async (def) => {
          const tracks = await searchITunesTracks(def.query, 8);
          return {
            id: def.id,
            name: def.name,
            description: def.description,
            tracks,
            isCustom: false,
            images: tracks[0]?.album?.images || [],
          };
        })
      );
      const seeded = results
        .filter((r) => r.status === 'fulfilled' && r.value.tracks.length > 0)
        .map((r) => r.value);

      if (seeded.length) {
        setPlaylists((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          return [...prev, ...seeded.filter((s) => !existingIds.has(s.id))];
        });
      }
    } finally {
      setSeeding(false);
    }
  }, []);

  useEffect(() => {
    if (playlists.length === 0) {
      seedStarterPlaylists();
    }
  }, []);

  // Hydrate saved local audio files & cover art from IndexedDB on reload
  useEffect(() => {
    let cancelled = false;
    loadAllLocalTracksByPlaylist()
      .then((grouped) => {
        if (cancelled || !grouped.size) return;
        setPlaylists((prev) => {
          const next = prev.map((p) => {
            const saved = grouped.get(p.id);
            if (!saved?.length) return p;
            grouped.delete(p.id);
            const bestImages =
              saved.find(
                (t) =>
                  t.album?.images?.[0]?.url &&
                  !String(t.album.images[0].url).includes('data:image/svg')
              )?.album?.images ||
              p.images ||
              [];
            return {
              ...p,
              tracks: saved,
              images: bestImages,
              isLocal: true,
            };
          });
          // If any IndexedDB playlist wasn't in localStorage (e.g. localStorage cleared), restore it!
          const extras = [];
          for (const [plId, saved] of grouped.entries()) {
            if (!saved.length) continue;
            const isSingle = plId === 'local_pl_single';
            const fallbackName = isSingle
              ? 'Local'
              : plId.replace(/^local_pl_/, '').replace(/_/g, ' ');
            extras.push({
              id: plId,
              name: fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1),
              description: isSingle ? 'Your uploaded local songs' : `Local folder · ${fallbackName}`,
              tracks: saved,
              isCustom: true,
              isLocal: true,
              localKind: isSingle ? 'single' : 'folder',
              sourceKey: isSingle ? 'local_single' : `local_folder_${plId.replace(/^local_pl_/, '')}`,
              images: saved[0]?.album?.images || [],
            });
          }
          return extras.length ? [...extras, ...next] : next;
        });
      })
      .finally(() => {
        if (!cancelled) setLocalHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isTrackLiked = useCallback(
    (trackId) => likedTracks.some((t) => t.id === trackId),
    [likedTracks]
  );

  const toggleLocalLike = useCallback((track) => {
    if (!track?.id) return;
    setLikedTracks((prev) => {
      if (prev.some((t) => t.id === track.id)) {
        return prev.filter((t) => t.id !== track.id);
      }
      return [track, ...prev];
    });
  }, []);

  const createPlaylist = useCallback((name, description = 'Custom playlist') => {
    const clean = (name || '').trim();
    if (!clean) return null;
    const pl = {
      id: `pl_${Date.now()}`,
      name: clean,
      description,
      tracks: [],
      isCustom: true,
      images: [],
    };
    setPlaylists((prev) => [pl, ...prev]);
    return pl;
  }, []);

  const deletePlaylist = useCallback((playlistId) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
    deleteLocalPlaylistFromStore(playlistId);
  }, []);

  const renamePlaylist = useCallback((playlistId, nextName) => {
    const clean = (nextName || '').trim();
    if (!playlistId || !clean) return;
    setPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, name: clean } : p))
    );
  }, []);

  const upsertLocalPlaylist = useCallback(({ tracks, label, kind = 'folder' }) => {
    if (!tracks?.length) return null;
    const isSingle = kind === 'single';
    const rawLabel = (label || (isSingle ? 'Local' : 'Local Folder')).trim();
    const slug = rawLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const sourceKey = isSingle ? 'local_single' : `local_folder_${slug || 'folder'}`;
    const playlistId = isSingle ? 'local_pl_single' : `local_pl_${slug || 'folder'}`;

    const cleanTracks = tracks.map((t) => {
      if (!t._file && !t._coverBlob) return t;
      const copy = { ...t };
      delete copy._file;
      delete copy._coverBlob;
      return copy;
    });

    const bestImages =
      cleanTracks.find(
        (t) => t.album?.images?.[0]?.url && !String(t.album.images[0].url).includes('data:image/svg')
      )?.album?.images ||
      cleanTracks[0]?.album?.images ||
      [];

    // Persist raw audio + cover blobs in IndexedDB so local songs survive page reloads!
    saveLocalPlaylistTracks(playlistId, tracks, { replace: !isSingle });

    setPlaylists((prev) => {
      const existingIdx = prev.findIndex(
        (p) => p.id === playlistId || p.sourceKey === sourceKey
      );
      if (existingIdx !== -1) {
        const existing = prev[existingIdx];
        // Merge tracks without duplicates (match on name + artist + rounded duration, or filename)
        const keyOf = (t) =>
          `${(t.name || '').toLowerCase()}|${(t.artists?.[0]?.name || '').toLowerCase()}|${Math.round(
            (t.duration_ms || 0) / 1000
          )}`;
        const merged = isSingle ? [...(existing.tracks || [])] : [...cleanTracks];
        if (isSingle) {
          const seen = new Set(merged.map(keyOf));
          for (const t of cleanTracks) {
            const k = keyOf(t);
            if (!seen.has(k)) {
              seen.add(k);
              merged.push(t);
            }
          }
        }
        const mergedImages =
          merged.find(
            (t) =>
              t.album?.images?.[0]?.url &&
              !String(t.album.images[0].url).includes('data:image/svg')
          )?.album?.images ||
          (existing.images?.length ? existing.images : bestImages);

        const updated = {
          ...existing,
          // Keep existing.name so user renames are ALWAYS remembered!
          tracks: merged,
          images: mergedImages,
          isLocal: true,
          localKind: kind,
          sourceKey,
        };
        const next = [...prev];
        next.splice(existingIdx, 1);
        return [updated, ...next];
      }

      const created = {
        id: playlistId,
        name: rawLabel,
        description: isSingle
          ? 'Your uploaded local songs'
          : `Local folder · ${rawLabel}`,
        tracks: [...cleanTracks],
        isCustom: true,
        isLocal: true,
        localKind: kind,
        sourceKey,
        images: bestImages,
      };
      return [created, ...prev];
    });

    return playlistId;
  }, []);

  const addTrackToPlaylist = useCallback((playlistId, track) => {
    if (!playlistId || !track?.id) return;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.tracks.some((t) => t.id === track.id)) return p;
        const nextTracks = [...p.tracks, track];
        return {
          ...p,
          tracks: nextTracks,
          images: nextTracks[0]?.album?.images || p.images,
        };
      })
    );
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId, trackId) => {
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const nextTracks = p.tracks.filter((t) => t.id !== trackId);
        return {
          ...p,
          tracks: nextTracks,
          images: nextTracks[0]?.album?.images || [],
        };
      })
    );
    if (String(trackId).startsWith('local_')) {
      deleteLocalTrackFromStore(trackId);
    }
  }, []);

  const reorderPlaylistTracks = useCallback((playlistId, fromIndex, toIndex) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const list = [...(p.tracks || [])];
        if (fromIndex >= list.length || toIndex >= list.length) return p;
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);
        if (p.isLocal) {
          updateLocalOrderInStore(
            p.id,
            list.map((t) => t.id)
          );
        }
        return {
          ...p,
          tracks: list,
        };
      })
    );
  }, []);

  const upsertYouTubePlaylist = useCallback(({ playlistId, name, description, tracks, thumbnail }) => {
    const cleanId = `yt_pl_${playlistId}`;
    const safeTracks = (tracks || []).filter((t) => t?.id);
    if (!safeTracks.length) return null;
    const images = thumbnail
      ? [{ url: thumbnail }]
      : safeTracks[0]?.album?.images || [];
    setPlaylists((prev) => {
      const idx = prev.findIndex((p) => p.id === cleanId);
      const nextEntry = {
        id: cleanId,
        name: name || 'YouTube Playlist',
        description: description || 'Imported YouTube playlist',
        tracks: safeTracks,
        isCustom: true,
        isYouTube: true,
        images,
      };
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = nextEntry;
        return copy;
      }
      return [nextEntry, ...prev];
    });
    return cleanId;
  }, []);

  const recordRecent = useCallback((track) => {
    if (!track?.id) return;
    setRecentTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 8));
  }, []);

  return (
    <LocalLibraryContext.Provider
      value={{
        likedTracks,
        playlists,
        recentTracks,
        seeding,
        localHydrated,
        isTrackLiked,
        toggleLocalLike,
        createPlaylist,
        deletePlaylist,
        renamePlaylist,
        upsertLocalPlaylist,
        upsertYouTubePlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        reorderPlaylistTracks,
        recordRecent,
        seedStarterPlaylists,
      }}
    >
      {children}
    </LocalLibraryContext.Provider>
  );
};

export function useLocalLibrary() {
  const ctx = useContext(LocalLibraryContext);
  if (!ctx) throw new Error('useLocalLibrary must be used inside LocalLibraryProvider');
  return ctx;
}
