import { artworkUrl } from '../utils/providerAssets';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FaTimes, FaExpandAlt, FaRedo, FaExternalLinkAlt } from 'react-icons/fa';
import { discoverYouTubeVideoCandidates } from '../services/discovery/discoveryRouter';
import { buildCanonicalTrackKey, markCanonicalVideoFailed } from '../services/discovery/canonicalVideoStore';
import { usePlayer } from '../context/PlayerContext';
import '../styles/ytfallback.css';

let ytApiPromise = null;
const MAX_AUTO_SKIPS = 2;
const MINI_POS_KEY = 'vs_yt_mini_pos_v1';

function getMiniDims() {
  const isMob = typeof window !== 'undefined' && window.innerWidth <= 720;
  return isMob ? { w: 160, h: 90 } : { w: 224, h: 126 };
}

function clampMiniPos(x, y) {
  const { w, h } = getMiniDims();
  const pad = 8;
  const maxX = Math.max(pad, (window.innerWidth || 1280) - w - pad);
  const maxY = Math.max(pad, (window.innerHeight || 720) - h - pad);
  return {
    x: Math.round(Math.max(pad, Math.min(maxX, x))),
    y: Math.round(Math.max(pad, Math.min(maxY, y))),
  };
}

function readSavedMiniPos() {
  try {
    const raw = JSON.parse(localStorage.getItem(MINI_POS_KEY) || 'null');
    if (raw && typeof raw.x === 'number' && typeof raw.y === 'number') {
      return clampMiniPos(raw.x, raw.y);
    }
  } catch {}
  return null;
}

function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube Player API.'));
      };
      document.head.appendChild(script);
    }

    const check = setInterval(() => {
      if (window.YT?.Player) {
        clearInterval(check);
        resolve(window.YT);
      }
    }, 150);
    setTimeout(() => {
      clearInterval(check);
      if (!window.YT?.Player) {
        ytApiPromise = null;
        reject(new Error('YouTube Player API timed out.'));
      }
    }, 10000);
  });

  return ytApiPromise;
}

/**
 * Single persistent YouTube IFrame Player mounted once in Home.jsx:
 *   - ZERO audio pause or reload when switching MiniPlayer <-> Full Player!
 *   - Sets explicit integer HTML width/height + p.setSize(w, h) so YouTube's embed
 *     never falls back to its default 200x200 box inside the rounded album card!
 *   - Keeps Lyrics/Up Next/More sheets cleanly above via body[data-sheet-open="true"].
 */
const YouTubeFallbackModal = () => {
  const {
    ytTrack,
    ytPreloaded,
    isPlayerExpanded,
    openFullPlayer,
    closeYouTubeFull,
    togglePlay,
    queue,
    handleNext,
    registerYtController,
    syncYtPlayback,
    volume,
    isMuted,
  } = usePlayer();

  const [candidates, setCandidates] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [blockedSet, setBlockedSet] = useState(() => new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [broaderTried, setBroaderTried] = useState(false);
  const [slotRect, setSlotRect] = useState(null);
  const [expandSettled, setExpandSettled] = useState(false);
  const [miniPos, setMiniPos] = useState(() => readSavedMiniPos());
  const [isDraggingMini, setIsDraggingMini] = useState(false);
  const miniDragRef = useRef({ active: false, pointerId: null, startX: 0, startY: 0, origX: 0, origY: 0, moved: false });
  const dockRef = useRef(null);
  const autoSkipsRef = useRef(0);
  const gestureHandlersRef = useRef({ x: 0, y: 0, moved: false, locked: false, isHorizontal: false });
  const playerContainerRef = useRef(null);
  const iframeRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const pollTimerRef = useRef(null);
  const sizeRef = useRef({ w: 310, h: 310 });
  const autoplayKickRef = useRef(0);
  const kickTimersRef = useRef([]);
  const volumeStateRef = useRef({ volume, isMuted });
  const isExpandedRef = useRef(isPlayerExpanded);
  const stateRef = useRef({ candidates: [], activeIdx: 0, blocked: new Set(), queueLen: 0 });

  const clearKickTimers = useCallback(() => {
    kickTimersRef.current.forEach((id) => clearTimeout(id));
    kickTimersRef.current = [];
  }, []);

  useEffect(() => {
    if (!ytTrack) return;
    const pauseWhenHidden = () => {
      if (!document.hidden) return;
      clearKickTimers();
      autoplayKickRef.current = 0;
      ytPlayerRef.current?.pauseVideo?.();
      syncYtPlayback({ playing: false, buffering: false });
    };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden);
  }, [clearKickTimers, syncYtPlayback, ytTrack]);

  const scheduleAutoplayKick = useCallback((p, YT) => {
    clearKickTimers();
    if (document.hidden) {
      autoplayKickRef.current = 0;
      syncYtPlayback({ playing: false, buffering: false });
      return;
    }
    autoplayKickRef.current = 2;
    try {
      p.playVideo?.();
    } catch {}

    // Retry once quickly if YouTube lingers in CUED (5) or UNSTARTED (-1) after load/mount
    const t1 = setTimeout(() => {
      if (document.hidden) return;
      try {
        const st = p.getPlayerState?.();
        if (st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING) return;
        if (autoplayKickRef.current > 0) {
          autoplayKickRef.current -= 1;
          p.playVideo?.();
        }
      } catch {}
    }, 220);

    // Clear loader promptly if video is ready & waiting for a user tap (autoplay policy block)
    const t2 = setTimeout(() => {
      try {
        const st = p.getPlayerState?.();
        if (st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING) {
          autoplayKickRef.current = 0;
          syncYtPlayback({ playing: false, buffering: false });
        }
      } catch {
        syncYtPlayback({ playing: false, buffering: false });
      }
    }, 750);

    kickTimersRef.current.push(t1, t2);
  }, [clearKickTimers, syncYtPlayback]);

  useEffect(() => {
    volumeStateRef.current = { volume, isMuted };
  }, [volume, isMuted]);

  useEffect(() => {
    isExpandedRef.current = isPlayerExpanded;
  }, [isPlayerExpanded]);

  useEffect(() => {
    stateRef.current = { candidates, activeIdx, blocked: blockedSet, queueLen: queue?.length || 0 };
  }, [candidates, activeIdx, blockedSet, queue?.length]);

  const computeIframeDims = useCallback((w, h, inlineMode = false) => {
    const rw = Math.max(120, Math.round(w));
    const rh = Math.max(80, Math.round(h));
    if (inlineMode && rw / rh < 1.55) {
      // Keep official 16:9 video centered & uncropped inside square slots so top/bottom show Ambient Mode
      return { w: rw, h: Math.min(rh, Math.max(80, Math.round((rw * 9) / 16))) };
    }
    return { w: rw, h: rh };
  }, []);

  const applyIframePixelSize = useCallback((w, h, inlineMode = false) => {
    const { w: rw, h: rh } = computeIframeDims(w, h, inlineMode);
    sizeRef.current = { w: rw, h: rh };
    let el = iframeRef.current;
    try {
      el = ytPlayerRef.current?.getIframe?.() || el;
    } catch {}
    if (el) {
      el.setAttribute('width', String(rw));
      el.setAttribute('height', String(rh));
      el.style.width = `${rw}px`;
      el.style.height = `${rh}px`;
    }
    try {
      ytPlayerRef.current?.setSize?.(rw, rh);
    } catch {}
  }, [computeIframeDims]);

  // Keep the inline YouTube video synced with .full-player-overlay's expand animation
  // so it never pops into its fullscreen slot before the overlay finishes sweeping open.
  useEffect(() => {
    if (!isPlayerExpanded || !ytTrack) {
      setExpandSettled(false);
      return;
    }
    setExpandSettled(false);
    const delayMs = window.innerWidth <= 720 ? 120 : 210;
    const t = setTimeout(() => setExpandSettled(true), delayMs);
    return () => clearTimeout(t);
  }, [isPlayerExpanded, ytTrack]);

  // Measure the active slot (SongCard artwork box on desktop, .mnp-art-slide-center on mobile)
  useLayoutEffect(() => {
    if (!ytTrack || !isPlayerExpanded) {
      setSlotRect(null);
      const isMob = window.innerWidth <= 720;
      applyIframePixelSize(isMob ? 158 : 222, isMob ? 88 : 124, false);
      return;
    }

    let rafId = 0;
    let lastKey = '';
    const measure = () => {
      const slot = document.querySelector('[data-yt-slot="desktop"], [data-yt-slot="mobile"]');
      if (!slot) {
        if (lastKey !== 'none') {
          lastKey = 'none';
          setSlotRect(null);
        }
        return;
      }
      const anchor =
        slot.dataset.ytSlot === 'mobile'
          ? slot.closest('.mnp-artwork-stage') || slot
          : slot;
      const r = anchor.getBoundingClientRect();
      if (r.width < 80 || r.height < 60) {
        if (lastKey !== 'none') {
          lastKey = 'none';
          setSlotRect(null);
        }
        return;
      }
      const next = {
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
      const key = `${next.top},${next.left},${next.width},${next.height}`;
      if (key !== lastKey) {
        lastKey = key;
        setSlotRect(next);
        // Inset by 2px to account for the crisp 1px glass border on .ytf-video-box
        applyIframePixelSize(next.width - 2, next.height - 2, true);
      }
    };

    measure();
    const tick = () => {
      measure();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('vs-yt-slot-change', measure);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('vs-yt-slot-change', measure);
    };
  }, [ytTrack, isPlayerExpanded, applyIframePixelSize]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    pollTimerRef.current = setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      try {
        const cur = Number(p.getCurrentTime()) || 0;
        const dur = Number(p.getDuration()) || 0;
        syncYtPlayback({ currentTime: cur, dur: dur > 0 ? dur : undefined });
      } catch {}
    }, 250);
  }, [stopPolling, syncYtPlayback]);

  const destroyPlayer = useCallback(() => {
    clearKickTimers();
    stopPolling();
    registerYtController(null);
    iframeRef.current = null;
    try {
      ytPlayerRef.current?.destroy?.();
    } catch {}
    ytPlayerRef.current = null;
  }, [clearKickTimers, stopPolling, registerYtController]);

  const runSearch = useCallback(async (mode = 'primary') => {
    if (!ytTrack) return;
    const artist = ytTrack.artists?.[0]?.name || '';
    const cleanArtist =
      artist && artist !== 'Local File' && artist !== 'Unknown Artist' ? artist : '';
    const query =
      mode === 'topic'
        ? `${ytTrack.name} ${cleanArtist} Topic`.trim()
        : mode === 'broader'
          ? `${ytTrack.name} lyrics`
          : `${ytTrack.name} ${cleanArtist}`.trim();

    autoSkipsRef.current = 0;
    setLoading(true);
    setError('');
    setBlockedSet(new Set());
    setActiveIdx(0);
    if (mode === 'broader' || mode === 'topic') setBroaderTried(true);

    try {
      const res = await discoverYouTubeVideoCandidates(query, {
        maxResults: 15,
        titleHint: ytTrack.name,
        artistHint: cleanArtist,
        albumHint: ytTrack.album?.name || '',
        durationMsHint: ytTrack.full_duration_ms || ytTrack.duration_ms || 0,
        skipCanonicalCache: mode !== 'primary',
      });
      const results = (res.candidates || []).map(
        (c) =>
          c.raw || {
            videoId: c.videoId,
            title: c.title,
            channelTitle: c.artist,
            thumbnail: c.artworkUrl,
            durationSec: c.durationSec,
          }
      );
      if (!results.length) {
        setCandidates([]);
        setError(res.reason || 'No matching embeddable uploads found.');
        syncYtPlayback({ playing: false, buffering: false });
      } else {
        setCandidates(results);
      }
    } catch (err) {
      setCandidates([]);
      setError(err?.message || 'Could not search YouTube right now.');
      syncYtPlayback({ playing: false, buffering: false });
    } finally {
      setLoading(false);
    }
  }, [ytTrack, syncYtPlayback]);

  useEffect(() => {
    if (!ytTrack) {
      destroyPlayer();
      setCandidates([]);
      setActiveIdx(0);
      setBlockedSet(new Set());
      setError('');
      setBroaderTried(false);
      autoSkipsRef.current = 0;
      return;
    }
    setBroaderTried(false);
    autoSkipsRef.current = 0;
    if (ytPreloaded?.candidates?.length) {
      setLoading(false);
      setError('');
      setBlockedSet(new Set());
      setCandidates(ytPreloaded.candidates);
      setActiveIdx(
        Math.max(0, Math.min(ytPreloaded.candidates.length - 1, Number(ytPreloaded.initialIndex) || 0))
      );
      return;
    }
    runSearch('primary');
  }, [ytTrack, ytPreloaded, runSearch, destroyPlayer]);

  const activeCandidate = candidates[activeIdx] || null;

  const advanceToNextPlayable = useCallback((failedIdx, code) => {
    const { candidates: list, blocked } = stateRef.current;
    const nextBlocked = new Set(blocked);
    nextBlocked.add(failedIdx);
    setBlockedSet(nextBlocked);

    const isRawIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(window.location.hostname || '');
    if (isRawIp && (code === 150 || code === 101 || code === 153)) {
      setError(`YouTube blocks music embeds on raw IP (${window.location.hostname}). Open http://localhost:5173 or Netlify HTTPS.`);
      return;
    }

    // Invalidate permanently cached videoId ONLY on true embed/deleted errors (100/101/150)
    const failedCandidate = list[failedIdx];
    if (failedCandidate?.videoId && [100, 101, 150].includes(code) && ytTrack?.name) {
      const tk = buildCanonicalTrackKey(ytTrack.name, ytTrack.artists?.[0]?.name || '');
      markCanonicalVideoFailed(tk, failedCandidate.videoId, `yt-error-${code}`).catch(() => {});
    }

    if (autoSkipsRef.current >= MAX_AUTO_SKIPS) {
      setError(`Embed blocked (error ${code}). Try Next or Topic audio.`);
      return;
    }

    for (let i = 1; i <= list.length; i++) {
      const candidateIdx = (failedIdx + i) % list.length;
      if (!nextBlocked.has(candidateIdx)) {
        autoSkipsRef.current += 1;
        setActiveIdx(candidateIdx);
        return;
      }
    }
    setError(`All matching versions blocked embedding (error ${code}).`);
  }, []);

  useEffect(() => {
    if (!ytTrack || !activeCandidate?.videoId || !playerContainerRef.current) return;
    let cancelled = false;

    const mountOrLoad = async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (cancelled || !playerContainerRef.current) return;

        if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
          const video = { videoId: activeCandidate.videoId, startSeconds: 0 };
          if (document.hidden) ytPlayerRef.current.cueVideoById(video);
          else ytPlayerRef.current.loadVideoById(video);
          applyIframePixelSize(sizeRef.current.w, sizeRef.current.h, isExpandedRef.current);
          scheduleAutoplayKick(ytPlayerRef.current, YT);
          return;
        }

        // Explicitly compute pixel size from the live container BEFORE creating the iframe
        // so YouTube's embed JS never defaults to a 200x200 box in the top-left corner!
        const hostRect = playerContainerRef.current.getBoundingClientRect();
        const isMob = window.innerWidth <= 720;
        const rawW = hostRect.width >= 120 ? Math.round(hostRect.width) : isMob ? 160 : 224;
        const rawH = hostRect.height >= 80 ? Math.round(hostRect.height) : isMob ? 90 : 126;
        const { w: initW, h: initH } = computeIframeDims(rawW, rawH, isExpandedRef.current);
        sizeRef.current = { w: initW, h: initH };

        playerContainerRef.current.innerHTML = '';
        const iframe = document.createElement('iframe');
        const params = new URLSearchParams({
          enablejsapi: '1',
          autoplay: document.hidden ? '0' : '1',
          playsinline: '1',
          controls: '0',
          disablekb: '1',
          fs: '0',
          iv_load_policy: '3',
          rel: '0',
          modestbranding: '1',
          origin: window.location.origin,
          widget_referrer: window.location.href,
        });
        iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(activeCandidate.videoId)}?${params.toString()}`;
        iframe.title = activeCandidate.title || ytTrack.name;
        iframe.setAttribute('width', String(initW));
        iframe.setAttribute('height', String(initH));
        iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        iframe.className = 'ytf-iframe';
        iframe.style.width = `${initW}px`;
        iframe.style.height = `${initH}px`;
        playerContainerRef.current.appendChild(iframe);
        iframeRef.current = iframe;

        ytPlayerRef.current = new YT.Player(iframe, {
          events: {
            onReady: (ev) => {
              const p = ev.target;
              applyIframePixelSize(sizeRef.current.w, sizeRef.current.h, isExpandedRef.current);
              setTimeout(() => applyIframePixelSize(sizeRef.current.w, sizeRef.current.h, isExpandedRef.current), 180);
              try {
                const { volume: v, isMuted: m } = volumeStateRef.current;
                if (m || v === 0) p.mute?.();
                else {
                  p.unMute?.();
                  p.setVolume?.(Math.round(v * 100));
                }
              } catch {}
              registerYtController({
                play: () => {
                  if (!document.hidden) p.playVideo?.();
                },
                pause: () => p.pauseVideo?.(),
                seekTo: (sec) => p.seekTo?.(sec, true),
                setVolume: (pct) => p.setVolume?.(pct),
                mute: () => p.mute?.(),
                unMute: () => p.unMute?.(),
              });
              try {
                const dur = Number(p.getDuration?.()) || 0;
                if (dur > 0) syncYtPlayback({ dur });
              } catch {}
              scheduleAutoplayKick(p, YT);
            },
            onStateChange: (ev) => {
              const p = ev.target;
              if (document.hidden) {
                if ([YT.PlayerState.PLAYING, YT.PlayerState.BUFFERING].includes(ev.data)) p.pauseVideo?.();
                syncYtPlayback({ playing: false, buffering: false });
                return;
              }
              if (ev.data === YT.PlayerState.CUED || ev.data === YT.PlayerState.UNSTARTED) {
                if (autoplayKickRef.current > 0) {
                  autoplayKickRef.current -= 1;
                  try {
                    p.playVideo?.();
                  } catch {}
                } else {
                  // Cued and waiting for user play tap — never spin the loader!
                  syncYtPlayback({ playing: false, buffering: false });
                }
              } else if (ev.data === YT.PlayerState.PLAYING) {
                clearKickTimers();
                autoplayKickRef.current = 0;
                autoSkipsRef.current = 0;
                setError('');
                applyIframePixelSize(sizeRef.current.w, sizeRef.current.h, isExpandedRef.current);
                const dur = Number(p.getDuration?.()) || 0;
                const cur = Number(p.getCurrentTime?.()) || 0;
                syncYtPlayback({ playing: true, buffering: false, currentTime: cur, dur });
                startPolling();
              } else if (ev.data === YT.PlayerState.PAUSED) {
                clearKickTimers();
                autoplayKickRef.current = 0;
                stopPolling();
                const cur = Number(p.getCurrentTime?.()) || 0;
                syncYtPlayback({ playing: false, buffering: false, currentTime: cur });
              } else if (ev.data === YT.PlayerState.BUFFERING) {
                syncYtPlayback({ buffering: true });
                const guard = setTimeout(() => {
                  try {
                    const st = p.getPlayerState?.();
                    if (st !== YT.PlayerState.BUFFERING) {
                      syncYtPlayback({ playing: st === YT.PlayerState.PLAYING, buffering: false });
                    }
                  } catch {
                    syncYtPlayback({ buffering: false });
                  }
                }, 1400);
                kickTimersRef.current.push(guard);
              } else if (ev.data === YT.PlayerState.ENDED) {
                clearKickTimers();
                stopPolling();
                syncYtPlayback({ playing: false, buffering: false });
                if (stateRef.current.queueLen > 1) {
                  closeYouTubeFull();
                  handleNext(false);
                }
              }
            },
            onError: (ev) => {
              clearKickTimers();
              syncYtPlayback({ playing: false, buffering: false });
              const code = ev?.data;
              if ([100, 101, 150, 153].includes(code)) {
                stopPolling();
                advanceToNextPlayable(stateRef.current.activeIdx, code);
              }
            },
          },
        });
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Could not start YouTube player.');
      }
    };

    mountOrLoad();
    return () => {
      cancelled = true;
    };
  }, [
    ytTrack,
    activeCandidate?.videoId,
    applyIframePixelSize,
    advanceToNextPlayable,
    computeIframeDims,
    clearKickTimers,
    scheduleAutoplayKick,
    registerYtController,
    syncYtPlayback,
    startPolling,
    stopPolling,
    closeYouTubeFull,
    handleNext,
  ]);

  useEffect(() => {
    const onResize = () => {
      setMiniPos((prev) => (prev ? clampMiniPos(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => destroyPlayer();
  }, [destroyPlayer]);

  if (!ytTrack) return null;

  const isInline = Boolean(isPlayerExpanded && slotRect);
  const inlineStyle = isInline
    ? {
        top: `${slotRect.top}px`,
        left: `${slotRect.left}px`,
        width: `${slotRect.width}px`,
        height: `${slotRect.height}px`,
        transform: expandSettled
          ? 'translate3d(var(--yt-swipe-x, 0px), calc(var(--yt-swipe-y, 0px) + var(--mnp-pull-y, 0px)), 0) scale(var(--yt-swipe-scale, 1)) rotate(var(--yt-swipe-rot, 0deg))'
          : 'translate3d(0px, 12px, 0) scale(0.96)',
        opacity: expandSettled ? 'var(--yt-swipe-op, 1)' : 0,
      }
    : miniPos
      ? {
          left: `${miniPos.x}px`,
          top: `${miniPos.y}px`,
          right: 'auto',
          bottom: 'auto',
        }
      : undefined;

  const handleMiniPointerDown = (e) => {
    if (isInline || e.button > 0) return;
    const dockEl = dockRef.current;
    if (!dockEl) return;
    const rect = dockEl.getBoundingClientRect();
    miniDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDraggingMini(true);
  };

  const handleMiniPointerMove = (e) => {
    const st = miniDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) st.moved = true;
    if (st.moved) {
      setMiniPos(clampMiniPos(st.origX + dx, st.origY + dy));
    }
  };

  const handleMiniPointerUp = (e) => {
    const st = miniDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const didMove = st.moved;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    st.active = false;
    st.pointerId = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setIsDraggingMini(false);

    if (didMove) {
      const finalPos = clampMiniPos(st.origX + dx, st.origY + dy);
      setMiniPos(finalPos);
      try {
        localStorage.setItem(MINI_POS_KEY, JSON.stringify(finalPos));
      } catch {}
    } else {
      togglePlay();
    }
  };

  const dispatchSwipe = (type, payload = {}) => {
    window.dispatchEvent(new CustomEvent('vs-yt-swipe', { detail: { type, ...payload } }));
  };

  const goNextVersion = () => {
    if (candidates.length < 2) return;
    autoSkipsRef.current = 0;
    setError('');
    setActiveIdx((i) => (i + 1) % candidates.length);
  };

  const ambientUrl =
    activeCandidate?.thumbnail ||
    (activeCandidate?.videoId ? `https://i.ytimg.com/vi/${activeCandidate.videoId}/hqdefault.jpg` : '') ||
    ytTrack?.album?.images?.[0]?.url ||
    '';

  return (
    <div
      ref={dockRef}
      className={`ytf-dock ${isInline ? 'is-inline' : 'is-mini'} ${isInline && !expandSettled ? 'is-syncing' : ''} ${isDraggingMini ? 'is-dragging' : ''}`}
      style={inlineStyle}
      role="region"
      aria-label={`YouTube player for ${ytTrack.name}`}
    >
      {/* Outer Ambient Mode glow matching the playing video (desktop & mobile fullscreen) */}
      {isInline && ambientUrl && (
        <div
          className="ytf-ambient-halo"
          style={{ backgroundImage: `url("${artworkUrl(ambientUrl)}")` }}
          aria-hidden="true"
        />
      )}

      <div className="ytf-video-box">
        {/* Inner blurred Ambient Mode backdrop eliminating flat black bars around 16:9 videos */}
        {isInline && ambientUrl && (
          <div className="ytf-ambient-bg" aria-hidden="true">
            <img
              src={artworkUrl(ambientUrl)}
              alt=""
              className="ytf-ambient-img"
              draggable={false}
            />
            <div className="ytf-ambient-scrim" />
          </div>
        )}
        <div ref={playerContainerRef} className="ytf-iframe-host" />

        {/* Transparent gesture shield: tap directly on video to play/pause, swipe directly across video! */}
        {isInline && !loading && !error && (
          <div
            className="ytf-gesture-layer"
            aria-label="Tap to play or pause, swipe to skip"
            onClick={() => {
              if (gestureHandlersRef.current.moved) {
                gestureHandlersRef.current.moved = false;
                return;
              }
              togglePlay();
            }}
            onTouchStart={(e) => {
              const t = e.touches?.[0];
              if (!t) return;
              gestureHandlersRef.current = {
                x: t.clientX,
                y: t.clientY,
                moved: false,
                locked: false,
                isHorizontal: false,
              };
              dispatchSwipe('start', { clientX: t.clientX, clientY: t.clientY });
            }}
            onTouchMove={(e) => {
              const t = e.touches?.[0];
              if (!t) return;
              const dx = t.clientX - gestureHandlersRef.current.x;
              const dy = t.clientY - gestureHandlersRef.current.y;
              if (!gestureHandlersRef.current.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                gestureHandlersRef.current.locked = true;
                gestureHandlersRef.current.isHorizontal = Math.abs(dx) > Math.abs(dy);
              }
              if (gestureHandlersRef.current.isHorizontal) {
                gestureHandlersRef.current.moved = true;
              }
              dispatchSwipe('move', { clientX: t.clientX, clientY: t.clientY });
            }}
            onTouchEnd={() => dispatchSwipe('end')}
            onTouchCancel={() => dispatchSwipe('end')}
          />
        )}

        {loading && (
          <div className="ytf-overlay">
            <span className="ytf-spinner" />
          </div>
        )}

        {!loading && error && (
          <div className="ytf-overlay">
            <p className="ytf-err-text">{error}</p>
            <div className="ytf-err-actions">
              {candidates.length > 1 && (
                <button type="button" className="ytf-retry-btn" onClick={goNextVersion}>
                  Next version
                </button>
              )}
              {!broaderTried && (
                <button type="button" className="ytf-retry-btn" onClick={() => runSearch('topic')}>
                  <FaRedo size={9} /> Topic
                </button>
              )}
              {activeCandidate?.videoId && (
                <a
                  href={`https://www.youtube.com/watch?v=${activeCandidate.videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="ytf-retry-btn"
                >
                  <FaExternalLinkAlt size={9} /> YT
                </a>
              )}
            </div>
          </div>
        )}

        {!isInline && !loading && !error && (
          <div
            className="ytf-mini-drag-layer"
            aria-label="Drag to move mini video, tap to play or pause"
            onPointerDown={handleMiniPointerDown}
            onPointerMove={handleMiniPointerMove}
            onPointerUp={handleMiniPointerUp}
            onPointerCancel={handleMiniPointerUp}
          />
        )}

        {!isInline && (
          <div className="ytf-mini-controls">
            <button
              type="button"
              className="ytf-mini-btn"
              onClick={openFullPlayer}
              aria-label="Expand player"
              title="Expand player"
            >
              <FaExpandAlt size={10} />
            </button>
            <button
              type="button"
              className="ytf-mini-btn"
              onClick={closeYouTubeFull}
              aria-label="Close video"
              title="Close video"
            >
              <FaTimes size={11} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default YouTubeFallbackModal;
