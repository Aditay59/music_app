import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import apiClient, { FALLBACK_COVER, isDemoMode, normalizeTrack } from '../Spotify/Spotify';
import { searchITunesTracks } from '../services/itunesApi';
import { resolveSeekableAudiusStream } from '../services/audiusApi';
import { useLocalLibrary } from './LocalLibraryContext';

const PlayerContext = createContext(null);
const LAST_SESSION_KEY = 'vs_last_session_v1';
const VOLUME_KEY = 'vs_volume_v2';
const EQ_KEY = 'vs_eq_v1';

export const EQ_BANDS = [
  { freq: 60, type: 'lowshelf', label: '60Hz' },
  { freq: 230, type: 'peaking', label: '230Hz', q: 1.0 },
  { freq: 910, type: 'peaking', label: '910Hz', q: 1.0 },
  { freq: 3600, type: 'peaking', label: '3.6k', q: 1.0 },
  { freq: 14000, type: 'highshelf', label: '14k' },
];

export const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0],
  'Bass Boost': [6, 4, 0, -1, 0],
  Vocal: [-2, 1, 5, 4, 1],
  Pop: [2, 1, 3, 2, 1],
  Rock: [4, 2, -2, 3, 4],
  'Lo-Fi': [3, 2, 0, -2, -5],
};

function readInitialEq() {
  try {
    const raw = JSON.parse(localStorage.getItem(EQ_KEY) || 'null');
    if (
      raw &&
      typeof raw === 'object' &&
      Array.isArray(raw.gains) &&
      raw.gains.length === EQ_BANDS.length
    ) {
      return {
        enabled: Boolean(raw.enabled),
        preset: typeof raw.preset === 'string' ? raw.preset : 'Custom',
        gains: raw.gains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0))),
      };
    }
  } catch {}
  return { enabled: false, preset: 'Flat', gains: [0, 0, 0, 0, 0] };
}

function readLastSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(LAST_SESSION_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const queue = Array.isArray(raw.queue)
        ? raw.queue.filter((t) => t && t.source !== 'local')
        : [];
      let index = 0;
      if (raw.lastTrackId && queue.length > 0) {
        const foundIdx = queue.findIndex((t) => t.id === raw.lastTrackId);
        index = foundIdx !== -1 ? foundIdx : Math.max(0, Math.min(queue.length - 1, Number(raw.index) || 0));
      } else if (queue.length > 0) {
        index = Math.max(0, Math.min(queue.length - 1, Number(raw.index) || 0));
      }
      return {
        queue,
        index,
        title: raw.title || '',
        lastTrackId: raw.lastTrackId || null,
        lastIsLocal: Boolean(raw.lastIsLocal),
      };
    }
  } catch {}
  return { queue: [], index: 0, title: '', lastTrackId: null, lastIsLocal: false };
}

export const PlayerProvider = ({ children }) => {
  const { isTrackLiked, toggleLocalLike, recordRecent, playlists: localPlaylists, localHydrated } =
    useLocalLibrary();
  const audioRef = useRef(null);
  if (!audioRef.current) {
    audioRef.current = new Audio();
    audioRef.current.preload = 'metadata';
    audioRef.current.crossOrigin = 'anonymous';
  }

  const initialSession = useRef(readLastSession()).current;
  const [queue, setQueue] = useState(initialSession.queue);
  const [queueTitle, setQueueTitle] = useState(initialSession.title);
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(
    Math.max(0, Math.min(Math.max(0, initialSession.queue.length - 1), initialSession.index))
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(() => {
    const t = initialSession.queue[initialSession.index] || initialSession.queue[0];
    return t?.full_duration_ms ? t.full_duration_ms / 1000 : 30;
  });
  const skipAutoplayOnHydrateRef = useRef(initialSession.queue.length > 0);
  const [volume, setVolumeState] = useState(() => {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null || raw.trim() === '') return 1;
    const saved = Number(raw);
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 1;
  });
  const lastNonZeroVolumeRef = useRef(volume > 0 ? volume : 1);
  const [isMuted, setIsMuted] = useState(false);
  const [eq, setEq] = useState(readInitialEq);
  const eqRef = useRef(eq);
  const eqGraphRef = useRef(null);
  useEffect(() => {
    eqRef.current = eq;
    try {
      localStorage.setItem(EQ_KEY, JSON.stringify(eq));
    } catch {}
  }, [eq]);

  const applyEqToGraph = useCallback((nextEq) => {
    const graph = eqGraphRef.current;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    graph.filters.forEach((filter, i) => {
      const target = nextEq.enabled ? nextEq.gains[i] || 0 : 0;
      filter.gain.setTargetAtTime(target, now, 0.025);
    });
  }, []);

  const ensureEqGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return null;
    if (eqGraphRef.current) {
      if (eqGraphRef.current.ctx.state === 'suspended') {
        eqGraphRef.current.ctx.resume().catch(() => {});
      }
      return eqGraphRef.current;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      const filters = EQ_BANDS.map((band) => {
        const node = ctx.createBiquadFilter();
        node.type = band.type;
        node.frequency.value = band.freq;
        if (band.q) node.Q.value = band.q;
        node.gain.value = 0;
        return node;
      });
      // Soft limiter so heavy boosts (e.g. Bass Boost +6dB) stay clean without crackling
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 12;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;

      let prev = source;
      filters.forEach((f) => {
        prev.connect(f);
        prev = f;
      });
      prev.connect(limiter);
      limiter.connect(ctx.destination);

      eqGraphRef.current = { ctx, source, filters, limiter };
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      applyEqToGraph(eqRef.current);
      return eqGraphRef.current;
    } catch {
      return null;
    }
  }, [applyEqToGraph]);

  useEffect(() => {
    if (eq.enabled) {
      ensureEqGraph();
    }
    applyEqToGraph(eq);
  }, [eq, ensureEqGraph, applyEqToGraph]);
  const [isShuffle, setIsShuffle] = useState(false);
  // Repeat modes: 'off' | 'all' | 'count' | 'one'
  const [repeatMode, setRepeatMode] = useState('off');
  const [repeatRemaining, setRepeatRemaining] = useState(0);
  const [autoplay, setAutoplayState] = useState(() => {
    const saved = localStorage.getItem('vs_autoplay');
    return saved === null ? true : saved === 'true';
  });
  const [isLoadingAutoplay, setIsLoadingAutoplay] = useState(false);
  const repeatStateRef = useRef({ mode: 'off', remaining: 0 });
  const autoplayRef = useRef(autoplay);
  const autoplayFetchRef = useRef(false);
  const queueRef = useRef(queue);
  const indexRef = useRef(currentIndex);
  useEffect(() => {
    repeatStateRef.current = { mode: repeatMode, remaining: repeatRemaining };
  }, [repeatMode, repeatRemaining]);
  useEffect(() => {
    autoplayRef.current = autoplay;
    localStorage.setItem('vs_autoplay', String(autoplay));
  }, [autoplay]);
  const restoredLocalRef = useRef(false);
  const localHydratedRef = useRef(localHydrated);
  useEffect(() => {
    localHydratedRef.current = localHydrated;
  }, [localHydrated]);

  // Restore exact last-played LOCAL song from IndexedDB once hydration completes
  useEffect(() => {
    if (restoredLocalRef.current || !localHydrated) return;
    restoredLocalRef.current = true;
    if (!initialSession.lastIsLocal || !initialSession.lastTrackId) return;

    for (const pl of localPlaylists) {
      const idx = (pl.tracks || []).findIndex((t) => t.id === initialSession.lastTrackId);
      if (idx !== -1) {
        skipAutoplayOnHydrateRef.current = true;
        setQueue(pl.tracks);
        setCurrentIndex(idx);
        setQueueTitle(initialSession.title || pl.name || 'Local');
        const dur = pl.tracks[idx]?.full_duration_ms || pl.tracks[idx]?.duration_ms || 30000;
        setDuration(dur / 1000);
        setProgress(0);
        setIsPlaying(false);
        return;
      }
    }
  }, [localHydrated, localPlaylists]);

  useEffect(() => {
    queueRef.current = queue;
    indexRef.current = currentIndex;
    const active = queue[currentIndex];
    if (!active?.id) return;

    // Wait until initial local restore runs so we never overwrite a saved local lastTrackId!
    if (initialSession.lastIsLocal && !restoredLocalRef.current) return;

    try {
      if (active.source === 'local') {
        localStorage.setItem(
          LAST_SESSION_KEY,
          JSON.stringify({
            lastTrackId: active.id,
            lastIsLocal: true,
            title: queueTitle,
            queue: [],
            index: 0,
          })
        );
        return;
      }

      // Window up to 20 non-local tracks centered around the active song so index is ALWAYS exact!
      const nonLocal = queue.filter((t) => t && t.source !== 'local');
      const activeNonLocalIdx = nonLocal.findIndex((t) => t.id === active.id);
      if (activeNonLocalIdx === -1) return;
      const start = Math.max(0, Math.min(nonLocal.length - 20, activeNonLocalIdx - 5));
      const slice = nonLocal.slice(start, start + 20);
      const savedIdx = Math.max(0, slice.findIndex((t) => t.id === active.id));

      localStorage.setItem(
        LAST_SESSION_KEY,
        JSON.stringify({
          lastTrackId: active.id,
          lastIsLocal: false,
          queue: slice,
          index: savedIdx,
          title: queueTitle,
        })
      );
    } catch {}
  }, [queue, currentIndex, queueTitle]);
  const [spotifyLikedIds, setSpotifyLikedIds] = useState(() => new Set());
  const [useEmbed, setUseEmbed] = useState(false);
  const [audioError, setAudioError] = useState('');

  const currentTrack = queue[currentIndex] || null;
  const loadedTrackIdRef = useRef(null);
  const pendingSeekRef = useRef(null); // holds { target, until } so stale timeupdate events can't snap slider back!

  // Append fresh similar tracks to the queue when reaching the end (Spotify / Apple Music Autoplay!)
  const fetchAndAppendAutoplay = useCallback(async (seedTrack, advanceAfter = false) => {
    if (!seedTrack || autoplayFetchRef.current || !isDemoMode()) return false;
    autoplayFetchRef.current = true;
    setIsLoadingAutoplay(true);
    try {
      const existingIds = new Set(queueRef.current.map((t) => t.id));
      existingIds.add(seedTrack.id);

      const artist = seedTrack.artists?.[0]?.name || '';
      const genre = seedTrack.genre || '';
      let candidates = [];

      if (artist) {
        const res = await searchITunesTracks(artist, 14);
        candidates = res.filter((t) => !existingIds.has(t.id));
      }
      if (candidates.length < 3 && genre) {
        const res = await searchITunesTracks(`${genre} hits`, 14);
        for (const t of res) {
          if (!existingIds.has(t.id) && !candidates.some((c) => c.id === t.id)) {
            candidates.push(t);
          }
        }
      }
      if (candidates.length === 0) {
        const res = await searchITunesTracks('top hits 2025', 14);
        candidates = res.filter((t) => !existingIds.has(t.id));
      }

      const additions = candidates.slice(0, 5).map((t) => ({ ...t, isAutoplay: true }));
      if (!additions.length) return false;

      const nextIdx = queueRef.current.length;
      setQueue((prev) => [...prev, ...additions]);
      if (advanceAfter) {
        setCurrentIndex(nextIdx);
      }
      return true;
    } catch {
      return false;
    } finally {
      autoplayFetchRef.current = false;
      setIsLoadingAutoplay(false);
    }
  }, []);

  // Pre-fetch related tracks when the user reaches the LAST song in queue (zero silence!)
  useEffect(() => {
    if (!autoplay || !isDemoMode() || repeatMode === 'all' || repeatMode === 'one') return;
    if (!currentTrack || queue.length === 0) return;
    if (currentIndex >= queue.length - 1) {
      fetchAndAppendAutoplay(currentTrack, false);
    }
  }, [autoplay, currentIndex, queue.length, currentTrack?.id, repeatMode, fetchAndAppendAutoplay]);

  const handleNext = useCallback(
    (fromAutoEnd = false) => {
      const { mode, remaining } = repeatStateRef.current;

      if (fromAutoEnd && mode === 'one') {
        if (audioRef.current && audioRef.current.src) {
          audioRef.current.currentTime = 0;
          audioRef.current.play().catch(() => {});
        }
        return;
      }

      if (fromAutoEnd && mode === 'count' && remaining > 0) {
        const nextRemaining = remaining - 1;
        setRepeatRemaining(nextRemaining);
        if (nextRemaining === 0) {
          setRepeatMode('off');
        }
        if (audioRef.current && audioRef.current.src) {
          audioRef.current.currentTime = 0;
          audioRef.current.play().catch(() => {});
        }
        return;
      }

      const q = queueRef.current;
      const prev = indexRef.current;
      if (!q.length) return;

      if (isShuffle && q.length > 1) {
        let next = prev;
        while (next === prev) {
          next = Math.floor(Math.random() * q.length);
        }
        setProgress(0);
        setCurrentIndex(next);
        return;
      }

      if (prev < q.length - 1) {
        setProgress(0);
        setCurrentIndex(prev + 1);
        return;
      }

      if (mode === 'all') {
        setProgress(0);
        setCurrentIndex(0);
        return;
      }

      // End of Up Next queue: seamlessly pull similar songs with Autoplay!
      if (autoplayRef.current && isDemoMode()) {
        fetchAndAppendAutoplay(q[prev], true);
      }
    },
    [isShuffle, fetchAndAppendAutoplay]
  );

  const handlePrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setProgress(0);
      return;
    }
    setProgress(0);
    setCurrentIndex((prev) => {
      if (!queue.length) return 0;
      return prev - 1 < 0 ? queue.length - 1 : prev - 1;
    });
  }, [queue.length]);

  // Single persistent Audio element listeners
  useEffect(() => {
    const audio = audioRef.current;
    const onTimeUpdate = () => {
      if (!audio.src || audio.readyState < 1) return;
      // Ignore stale timeupdate frames while a seek request (e.g. 20:00 on a 46-min Audius stream) is resolving!
      const pending = pendingSeekRef.current;
      if (pending && Date.now() < pending.until) {
        if (Math.abs((audio.currentTime || 0) - pending.target) > 2) return;
        pendingSeekRef.current = null;
      }
      setProgress(audio.currentTime || 0);
    };
    const onLoadedMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      setIsLoading(false);
    };
    const onSeeking = () => setIsLoading(true);
    const onSeeked = () => {
      const pending = pendingSeekRef.current;
      const cur = audio.currentTime || 0;
      if (pending && Date.now() < pending.until && Math.abs(cur - pending.target) > 3 && !pending.retried) {
        // Retry once if browser snapped back while Range headers settled
        pending.retried = true;
        try {
          audio.currentTime = pending.target;
          return;
        } catch {}
      }
      pendingSeekRef.current = null;
      setProgress(cur);
      setIsLoading(false);
    };
    const onEnded = () => handleNext(true);
    const onPlay = () => {
      setIsPlaying(true);
      setIsLoading(false);
    };
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => setIsLoading(true);
    const onCanPlay = () => setIsLoading(false);
    const onLoadStart = () => {
      if (audio.src) setIsLoading(true);
    };
    const onError = () => {
      setIsPlaying(false);
      setIsLoading(false);
      setAudioError('Audio preview unavailable for this track.');
      if (currentTrack?.source === 'spotify') {
        setUseEmbed(true);
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('seeking', onSeeking);
    audio.addEventListener('seeked', onSeeked);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('stalled', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('playing', onCanPlay);
    audio.addEventListener('loadstart', onLoadStart);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('seeking', onSeeking);
      audio.removeEventListener('seeked', onSeeked);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('stalled', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('playing', onCanPlay);
      audio.removeEventListener('loadstart', onLoadStart);
      audio.removeEventListener('error', onError);
    };
  }, [handleNext, currentTrack?.source]);

  useEffect(() => {
    const audio = audioRef.current;
    const shouldMute = isMuted || volume === 0;
    audio.muted = shouldMute;
    try {
      audio.volume = shouldMute ? 0 : volume;
    } catch {
      // iOS Safari treats audio.volume as read-only; audio.muted handles mute cleanly!
    }
    localStorage.setItem(VOLUME_KEY, String(volume));
  }, [volume, isMuted]);

  // Load new track ONLY when track ID changes (pause/resume never restarts!)
  useEffect(() => {
    const audio = audioRef.current;
    if (!currentTrack) {
      audio.pause();
      loadedTrackIdRef.current = null;
      return;
    }

    if (loadedTrackIdRef.current === currentTrack.id) return;
    loadedTrackIdRef.current = currentTrack.id;
    setAudioError('');
    setProgress(0);
    recordRecent(currentTrack);

    if (!currentTrack.preview_url) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setIsPlaying(false);
      setDuration(currentTrack.source === 'youtube' ? 0 : 30);
      setUseEmbed(currentTrack.source === 'spotify');
      return;
    }

    setUseEmbed(false);
    pendingSeekRef.current = null;
    if (currentTrack.full_duration_ms > 0) {
      setDuration(currentTrack.full_duration_ms / 1000);
    }

    const startAudio = (srcUrl) => {
      if (loadedTrackIdRef.current !== currentTrack.id) return;
      audio.src = srcUrl;

      // On initial reload hydration, show the last played song paused without auto-blaring audio
      if (skipAutoplayOnHydrateRef.current) {
        skipAutoplayOnHydrateRef.current = false;
        setIsLoading(false);
        setIsPlaying(false);
        audio.load();
        if (pendingSeekRef.current) {
          try {
            audio.currentTime = pendingSeekRef.current.target;
          } catch {}
        }
        return;
      }

      setIsLoading(true);
      audio.load();
      audio.play().catch((err) => {
        setIsPlaying(false);
        setIsLoading(false);
        if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
          setAudioError('Could not play audio preview.');
        }
      });
    };

    // Pick a verified HTTP 206 (Accept-Ranges: bytes) mirror for Audius tracks — EVEN on reload hydration!
    // (Otherwise a refreshed Audius track fell back to the raw /stream URL that returns 200 octet-stream!)
    if (currentTrack.source === 'audius') {
      const wasHydrate = skipAutoplayOnHydrateRef.current;
      if (!wasHydrate) setIsLoading(true);
      const audiusId = String(currentTrack.id || '').replace(/^au_/, '');
      resolveSeekableAudiusStream(audiusId, currentTrack.preview_url).then((directUrl) => {
        startAudio(directUrl);
      });
      return;
    }

    startAudio(currentTrack.preview_url);
  }, [currentTrack, recordRecent]);

  // Sync Spotify likes if on real Spotify track
  useEffect(() => {
    if (!currentTrack?.id || isDemoMode() || currentTrack.source !== 'spotify') return;
    apiClient
      .get(`me/tracks/contains?ids=${currentTrack.id}`)
      .then((res) => {
        if (Array.isArray(res.data) && res.data[0]) {
          setSpotifyLikedIds((prev) => new Set(prev).add(currentTrack.id));
        }
      })
      .catch(() => {});
  }, [currentTrack?.id, currentTrack?.source]);

  // ── Media Session API (AirPods stem taps, Mac Control Center, iPhone Lock Screen!) ──
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    const cover = currentTrack.album?.images?.[0]?.url || FALLBACK_COVER;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.name || 'VibeStream',
        artist: (currentTrack.artists || []).map((a) => a.name).join(', ') || 'Unknown Artist',
        album: currentTrack.album?.name || 'VibeStream',
        artwork: cover.startsWith('data:')
          ? [{ src: cover, sizes: '512x512', type: 'image/svg+xml' }]
          : [
              { src: cover, sizes: '192x192', type: 'image/jpeg' },
              { src: cover, sizes: '512x512', type: 'image/jpeg' },
            ],
      });
    } catch {}

    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const audio = audioRef.current;
    const safeSet = (action, handler) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {}
    };

    safeSet('play', () => {
      if (audio?.src) audio.play().catch(() => {});
    });
    safeSet('pause', () => {
      if (audio) audio.pause();
    });
    safeSet('previoustrack', () => handlePrev());
    safeSet('nexttrack', () => handleNext(false));
    safeSet('seekto', (details) => {
      if (audio && audio.src && typeof details.seekTime === 'number') {
        audio.currentTime = Math.max(0, Math.min(audio.duration || 30, details.seekTime));
        setProgress(audio.currentTime);
      }
    });
    safeSet('seekbackward', (details) => {
      if (audio && audio.src) {
        const offset = details.seekOffset || 5;
        audio.currentTime = Math.max(0, audio.currentTime - offset);
        setProgress(audio.currentTime);
      }
    });
    safeSet('seekforward', (details) => {
      if (audio && audio.src) {
        const offset = details.seekOffset || 5;
        audio.currentTime = Math.min(audio.duration || 30, audio.currentTime + offset);
        setProgress(audio.currentTime);
      }
    });
  }, [handleNext, handlePrev]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if (!duration || !Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.max(0, Math.min(duration, progress)),
      });
    } catch {}
  }, [progress, duration]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (!currentTrack) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'i') {
        setIsPlayerExpanded((open) => !open);
      } else if (e.key === 'Escape' && isPlayerExpanded) {
        setIsPlayerExpanded(false);
      } else if (e.key === 'ArrowRight' && !useEmbed) {
        seekTo(Math.min(duration, (audioRef.current?.currentTime || 0) + 5));
      } else if (e.key === 'ArrowLeft' && !useEmbed) {
        seekTo(Math.max(0, (audioRef.current?.currentTime || 0) - 5));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const playTracks = useCallback((rawItems, startIndex = 0, title = '') => {
    const normalized = (rawItems || []).map(normalizeTrack).filter(Boolean);
    if (!normalized.length) return;
    skipAutoplayOnHydrateRef.current = false;
    setQueue(normalized);
    setQueueTitle(title);
    const safeIdx = Math.max(0, Math.min(normalized.length - 1, startIndex));
    setCurrentIndex(safeIdx);
    if (loadedTrackIdRef.current === normalized[safeIdx].id && normalized[safeIdx].preview_url) {
      audioRef.current.play().catch(() => {});
    }
  }, []);

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (!currentTrack.preview_url) {
      if (currentTrack.source !== 'itunes') setUseEmbed(true);
      return;
    }
    const audio = audioRef.current;
    skipAutoplayOnHydrateRef.current = false;
    if (eqRef.current.enabled) {
      ensureEqGraph();
    }
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [currentTrack, ensureEqGraph]);

  const seekTo = useCallback(
    (seconds) => {
      const audio = audioRef.current;
      if (!audio || !audio.src) return;
      const wasPlaying = !audio.paused;
      // Never clamp long streams (e.g. 46-min Audius mixes) to 30s when metadata duration is still resolving!
      const knownDur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : duration > 0
            ? duration
            : (currentTrack?.full_duration_ms || 30000) / 1000;
      const clamped = Math.max(0, Math.min(knownDur, seconds));

      // Lock visual progress at target for up to 3.5s while HTTP Range buffering resolves
      pendingSeekRef.current = { target: clamped, until: Date.now() + 3500 };
      setProgress(clamped);
      setIsLoading(true);
      try {
        audio.currentTime = clamped;
      } catch {
        setIsLoading(false);
      }
      if (wasPlaying && audio.paused) {
        audio.play().catch(() => {});
      }
    },
    [duration, currentTrack?.full_duration_ms]
  );

  const setVolume = useCallback((val) => {
    const clamped = Math.max(0, Math.min(1, Number(val)));
    if (clamped > 0) {
      lastNonZeroVolumeRef.current = clamped;
      setIsMuted(false);
    } else {
      setIsMuted(true);
    }
    setVolumeState(clamped);
  }, []);

  const toggleMute = useCallback(() => {
    if (isMuted || volume === 0) {
      // Restores last audible level (or 100% if user dragged slider to 0)
      const restore = lastNonZeroVolumeRef.current > 0.02 ? lastNonZeroVolumeRef.current : 1;
      setVolumeState(restore);
      setIsMuted(false);
    } else {
      lastNonZeroVolumeRef.current = volume;
      setIsMuted(true);
    }
  }, [isMuted, volume]);

  const toggleEq = useCallback(() => {
    setEq((prev) => {
      const next = { ...prev, enabled: !prev.enabled };
      if (next.enabled) ensureEqGraph();
      return next;
    });
  }, [ensureEqGraph]);

  const setEqBand = useCallback(
    (index, dbValue) => {
      const clamped = Math.max(-12, Math.min(12, Math.round(Number(dbValue) * 2) / 2));
      ensureEqGraph();
      setEq((prev) => {
        const gains = [...prev.gains];
        gains[index] = clamped;
        return { enabled: true, preset: 'Custom', gains };
      });
    },
    [ensureEqGraph]
  );

  const applyEqPreset = useCallback(
    (presetName) => {
      const presetGains = EQ_PRESETS[presetName];
      if (!presetGains) return;
      ensureEqGraph();
      setEq({
        enabled: true,
        preset: presetName,
        gains: [...presetGains],
      });
    },
    [ensureEqGraph]
  );

  const resetEq = useCallback(() => {
    setEq((prev) => ({
      ...prev,
      preset: 'Flat',
      gains: [0, 0, 0, 0, 0],
    }));
  }, []);

  const toggleShuffle = useCallback(() => setIsShuffle((s) => !s), []);
  const toggleAutoplay = useCallback(() => setAutoplayState((a) => !a), []);
  const openFullPlayer = useCallback(() => setIsPlayerExpanded(true), []);
  const closeFullPlayer = useCallback(() => setIsPlayerExpanded(false), []);

  // Playlist Repeat cycle: off -> all -> off
  const cycleRepeat = useCallback(() => {
    setRepeatMode((r) => (r === 'all' ? 'off' : 'all'));
    setRepeatRemaining(0);
  }, []);

  // Dedicated "Repeat Same Song" button: click multiple times to repeat 1x, 2x, 3x, ∞, then off!
  const bumpRepeatSong = useCallback(() => {
    if (repeatMode === 'count') {
      if (repeatRemaining < 3) {
        setRepeatRemaining((c) => c + 1);
      } else {
        setRepeatMode('one');
        setRepeatRemaining(0);
      }
    } else if (repeatMode === 'one') {
      setRepeatMode('off');
      setRepeatRemaining(0);
    } else {
      setRepeatMode('count');
      setRepeatRemaining(1);
    }
  }, [repeatMode, repeatRemaining]);

  const removeFromQueue = useCallback(
    (index) => {
      setQueue((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const next = prev.filter((_, i) => i !== index);
        if (index < currentIndex) setCurrentIndex((i) => Math.max(0, i - 1));
        else if (index === currentIndex && next.length) {
          setCurrentIndex((i) => Math.min(i, next.length - 1));
        }
        return next;
      });
    },
    [currentIndex]
  );

  const isLiked = useCallback(
    (trackId) => {
      if (!trackId) return false;
      return isDemoMode() ? isTrackLiked(trackId) : spotifyLikedIds.has(trackId) || isTrackLiked(trackId);
    },
    [isTrackLiked, spotifyLikedIds]
  );

  const toggleLike = useCallback(
    async (trackOrId) => {
      const track = typeof trackOrId === 'object' ? normalizeTrack(trackOrId) : queue.find((t) => t.id === trackOrId);
      const trackId = typeof trackOrId === 'object' ? trackOrId?.id : trackOrId;
      if (!trackId) return;

      if (isDemoMode() || track?.source === 'itunes' || track?.source === 'audius' || track?.source === 'local') {
        if (track) toggleLocalLike(track);
        return;
      }

      const wasLiked = spotifyLikedIds.has(trackId);
      setSpotifyLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.delete(trackId);
        else next.add(trackId);
        return next;
      });
      try {
        if (wasLiked) await apiClient.delete(`me/tracks?ids=${trackId}`);
        else await apiClient.put(`me/tracks?ids=${trackId}`);
      } catch {
        // Fallback to saving locally if Spotify blocks write
        if (track) toggleLocalLike(track);
      }
    },
    [queue, spotifyLikedIds, toggleLocalLike]
  );

  // Backwards-compatible likedIds Set for quick checks in components
  const likedIds = new Set([
    ...spotifyLikedIds,
    ...queue.filter((t) => isTrackLiked(t.id)).map((t) => t.id),
  ]);

  return (
    <PlayerContext.Provider
      value={{
        queue,
        queueTitle,
        currentIndex,
        setCurrentIndex,
        currentTrack,
        isPlayerExpanded,
        openFullPlayer,
        closeFullPlayer,
        isPlaying,
        isLoading,
        progress,
        duration,
        volume,
        isMuted,
        eq,
        toggleEq,
        setEqBand,
        applyEqPreset,
        resetEq,
        isShuffle,
        repeatMode,
        repeatRemaining,
        autoplay,
        isLoadingAutoplay,
        useEmbed,
        setUseEmbed,
        audioError,
        likedIds,
        isLiked,
        playTracks,
        togglePlay,
        handleNext,
        handlePrev,
        seekTo,
        setVolume,
        toggleMute,
        toggleShuffle,
        toggleAutoplay,
        cycleRepeat,
        bumpRepeatSong,
        removeFromQueue,
        toggleLike,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
