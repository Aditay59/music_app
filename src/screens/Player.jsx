import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  FaChevronDown,
  FaHeart,
  FaRegHeart,
  FaMusic,
  FaTimes,
  FaListUl,
  FaCompass,
  FaCompactDisc,
} from 'react-icons/fa';
import {
  IoMdPause,
  IoMdPlay,
  IoMdSkipBackward,
  IoMdSkipForward,
  IoMdShuffle,
  IoMdVolumeHigh,
  IoMdVolumeOff,
} from 'react-icons/io';
import { MdLyrics, MdRepeatOne } from 'react-icons/md';
import apiClient, { FALLBACK_COVER, formatTime, getAlbumRouteId, isDemoMode } from '../Spotify/Spotify';
import { usePlayer } from '../context/PlayerContext';
import AudioPlayer from '../components/AudioPlayer';
import ProgressCircle from '../components/ProgressCircle';
import WavyTimeline from '../components/WavyTimeline';
import AddToPlaylistMenu from '../components/AddToPlaylistMenu';
import ArtistLinks from '../components/ArtistLinks';
import Queue from '../components/Queue';
import LyricsPanel from '../components/LyricsPanel';
import SongCard from '../components/SongCard';
import Widgets from '../components/Widgets';
import '../styles/globalStyles.css';
import '../styles/player.css';
import '../styles/mobileplayer.css';

function useIsMobile(breakpoint = 720) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= breakpoint : false
  );
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const update = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, [breakpoint]);
  return isMobile;
}

const Player = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile(720);
  const {
    queue,
    currentIndex,
    setCurrentIndex,
    currentTrack,
    ytTrack,
    closeFullPlayer,
    queueTitle,
    isPlaying,
    isLoading,
    progress,
    duration,
    volume,
    backgroundAudio,
    isMuted,
    isShuffle,
    repeatMode,
    repeatRemaining,
    isLiked,
    playTracks,
    togglePlay,
    handleNext,
    handlePrev,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    bumpRepeatSong,
    toggleLike,
  } = usePlayer();

  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState(null); // null | 'lyrics' | 'queue' | 'more'
  useEffect(() => {
    if (sheet) document.body.dataset.sheetOpen = 'true';
    else delete document.body.dataset.sheetOpen;
    return () => {
      delete document.body.dataset.sheetOpen;
    };
  }, [sheet]);
  const [showVolume, setShowVolume] = useState(false);
  const volumeWrapRef = useRef(null);
  const artStageRef = useRef(null);
  const mnpRootRef = useRef(null);
  const mnpPullRef = useRef({ active: false, x: 0, y: 0, t: 0, locked: false, isDown: false, dy: 0 });
  const sheetRef = useRef(null);
  const sheetPullRef = useRef({ active: false, x: 0, y: 0, t: 0, locked: false, isDown: false, dy: 0, fromHandle: false, scrollEl: null });
  const [artDragX, setArtDragX] = useState(0);
  const [artPhase, setArtPhase] = useState('idle'); // 'idle' | 'dragging' | 'settling' | 'snap-reset'
  const artTouchRef = useRef({ x: 0, y: 0, t: 0, lastDx: 0, moved: false, locked: false, isHorizontal: false, span: 300 });
  const artCommitTimerRef = useRef(null);
  const swipeCommittedRef = useRef(false);
  const lastTrackMetaRef = useRef({ id: currentTrack?.id || null, idx: currentIndex, cover: currentTrack?.album?.images?.[0]?.url || FALLBACK_COVER });
  const [autoTransition, setAutoTransition] = useState(null); // { cover, dir: -1 | 1, key }
  const autoAnimTimerRef = useRef(null);

  const hasAdjacent = queue.length > 1;
  const prevIndex = hasAdjacent ? (currentIndex - 1 + queue.length) % queue.length : -1;
  const nextIndex = hasAdjacent ? (currentIndex + 1) % queue.length : -1;
  const prevTrack = prevIndex >= 0 ? queue[prevIndex] : null;
  const nextTrack = nextIndex >= 0 ? queue[nextIndex] : null;

  useEffect(() => {
    return () => {
      if (artCommitTimerRef.current) clearTimeout(artCommitTimerRef.current);
      if (autoAnimTimerRef.current) clearTimeout(autoAnimTimerRef.current);
    };
  }, []);

  // Trigger the same slick card-stack swipe animation on auto-next / button skip / queue jump
  // useLayoutEffect runs synchronously before browser paint so the new cover NEVER flashes at center!
  useLayoutEffect(() => {
    const newId = currentTrack?.id || null;
    const prev = lastTrackMetaRef.current;
    const newCover = currentTrack?.album?.images?.[0]?.url || FALLBACK_COVER;

    if (!newId || !prev.id || newId === prev.id) {
      lastTrackMetaRef.current = { id: newId, idx: currentIndex, cover: newCover };
      return;
    }

    if (swipeCommittedRef.current) {
      swipeCommittedRef.current = false;
      lastTrackMetaRef.current = { id: newId, idx: currentIndex, cover: newCover };
      return;
    }

    let dir = -1; // default: forward / next
    if (queue.length > 1) {
      if (currentIndex === (prev.idx + 1) % queue.length) dir = -1;
      else if (currentIndex === (prev.idx - 1 + queue.length) % queue.length) dir = 1;
      else dir = currentIndex >= prev.idx ? -1 : 1;
    }

    setAutoTransition({ cover: prev.cover || FALLBACK_COVER, dir, key: `${newId}-${Date.now()}` });
    if (autoAnimTimerRef.current) clearTimeout(autoAnimTimerRef.current);
    autoAnimTimerRef.current = setTimeout(() => {
      setAutoTransition(null);
    }, 450);

    lastTrackMetaRef.current = { id: newId, idx: currentIndex, cover: newCover };
  }, [currentTrack?.id, currentIndex, queue.length]);

  const getSlideSpan = () => {
    const w = artStageRef.current?.offsetWidth || 300;
    return w + 24;
  };

  const handleArtTouchStart = (e) => {
    if (artPhase === 'settling') return;
    const t = e.touches?.[0];
    if (!t) return;
    const span = getSlideSpan();
    artTouchRef.current = {
      x: t.clientX,
      y: t.clientY,
      t: Date.now(),
      lastDx: 0,
      moved: false,
      locked: false,
      isHorizontal: false,
      span,
    };
  };

  const setYtSwipeVars = (dx = 0, span = 324) => {
    const root = document.documentElement.style;
    const r = Math.min(1, Math.abs(dx) / span);
    const tilt = Math.max(-14, Math.min(14, dx * 0.048));
    root.setProperty('--yt-swipe-x', `${dx}px`);
    root.setProperty('--yt-swipe-y', `${Math.abs(dx) * 0.03}px`);
    root.setProperty('--yt-swipe-rot', `${tilt}deg`);
    root.setProperty('--yt-swipe-scale', `${1 - 0.12 * r}`);
    root.setProperty('--yt-swipe-op', `${Math.max(0.32, 1 - 0.56 * r)}`);
  };

  useEffect(() => {
    if (!ytTrack) {
      setYtSwipeVars(0);
      delete document.body.dataset.ytSwiping;
    }
    return () => {
      delete document.body.dataset.ytSwiping;
    };
  }, [ytTrack, currentTrack?.id]);

  // Listen to gestures captured directly over the live YouTube video shield!
  useEffect(() => {
    const onYtSwipe = (ev) => {
      const d = ev?.detail;
      if (!d) return;
      if (d.type === 'start') {
        const span = getSlideSpan();
        artTouchRef.current = {
          x: d.clientX,
          y: d.clientY,
          t: Date.now(),
          lastDx: 0,
          moved: false,
          locked: false,
          isHorizontal: false,
          span,
        };
      } else if (d.type === 'move') {
        if (artPhase === 'settling') return;
        const dx = d.clientX - artTouchRef.current.x;
        const dy = d.clientY - artTouchRef.current.y;
        if (!artTouchRef.current.locked && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
          artTouchRef.current.locked = true;
          artTouchRef.current.isHorizontal = Math.abs(dx) > Math.abs(dy);
        }
        if (artTouchRef.current.isHorizontal) {
          artTouchRef.current.moved = true;
          document.body.dataset.ytSwiping = 'true';
          setArtPhase('dragging');
          const limit = artTouchRef.current.span || 324;
          const clamped = Math.max(-limit, Math.min(limit, dx * (hasAdjacent ? 1 : 0.28)));
          artTouchRef.current.lastDx = clamped;
          setArtDragX(clamped);
          setYtSwipeVars(clamped, limit);
        }
      } else if (d.type === 'end') {
        delete document.body.dataset.ytSwiping;
        if (!artTouchRef.current.moved) {
          setArtPhase('idle');
          setYtSwipeVars(0);
          return;
        }
        const dx = artTouchRef.current.lastDx;
        const elapsed = Date.now() - (artTouchRef.current.t || 0);
        const span = artTouchRef.current.span || 300;
        const threshold = Math.max(46, span * 0.2);
        const isFlick = elapsed < 260 && Math.abs(dx) >= 32;
        if (artTouchRef.current.isHorizontal && hasAdjacent) {
          if ((dx <= -threshold || (isFlick && dx < 0)) && nextTrack) {
            commitSwipe(-1);
            return;
          }
          if ((dx >= threshold || (isFlick && dx > 0)) && prevTrack) {
            commitSwipe(1);
            return;
          }
        }
        setArtPhase('settling');
        setArtDragX(0);
        setYtSwipeVars(0);
        if (artCommitTimerRef.current) clearTimeout(artCommitTimerRef.current);
        artCommitTimerRef.current = setTimeout(() => setArtPhase('idle'), 190);
      }
    };
    window.addEventListener('vs-yt-swipe', onYtSwipe);
    return () => window.removeEventListener('vs-yt-swipe', onYtSwipe);
  });

  const handleArtTouchMove = (e) => {
    if (artPhase === 'settling') return;
    const t = e.touches?.[0];
    if (!t) return;
    const dx = t.clientX - artTouchRef.current.x;
    const dy = t.clientY - artTouchRef.current.y;
    if (!artTouchRef.current.locked && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      artTouchRef.current.locked = true;
      artTouchRef.current.isHorizontal = Math.abs(dx) > Math.abs(dy);
    }
    if (artTouchRef.current.isHorizontal) {
      artTouchRef.current.moved = true;
      if (ytTrack) document.body.dataset.ytSwiping = 'true';
      setArtPhase('dragging');
      const limit = artTouchRef.current.span;
      // Gentle rubber-band resistance if there's only 1 track in queue
      const factor = hasAdjacent ? 1 : 0.28;
      const clamped = Math.max(-limit, Math.min(limit, dx * factor));
      artTouchRef.current.lastDx = clamped;
      setArtDragX(clamped);
      if (ytTrack) setYtSwipeVars(clamped, limit);
    }
  };

  const commitSwipe = (dir) => {
    const span = artTouchRef.current.span || getSlideSpan();
    delete document.body.dataset.ytSwiping;
    setArtPhase('settling');
    setArtDragX(dir * span);
    if (ytTrack) setYtSwipeVars(dir * span, span);
    if (artCommitTimerRef.current) clearTimeout(artCommitTimerRef.current);
    // Crisp 130ms fly-out so audio & next card start switching right away (no sluggish 260ms wait!)
    artCommitTimerRef.current = setTimeout(() => {
      swipeCommittedRef.current = true;
      setYtSwipeVars(0);
      if (dir === -1) {
        handleNext(false);
      } else {
        setCurrentIndex(prevIndex);
      }
      setArtPhase('snap-reset');
      setArtDragX(0);
      artTouchRef.current.lastDx = 0;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setArtPhase('idle');
        });
      });
    }, 130);
  };

  const handleArtTouchEnd = () => {
    delete document.body.dataset.ytSwiping;
    // Pure tap (no horizontal drag): never enter 'settling' so onClick toggles play/pause reliably!
    if (!artTouchRef.current.moved) {
      setArtPhase('idle');
      setYtSwipeVars(0);
      return;
    }
    const dx = artTouchRef.current.lastDx;
    const elapsed = Date.now() - (artTouchRef.current.t || 0);
    const span = artTouchRef.current.span || 300;
    const threshold = Math.max(46, span * 0.2);
    const isFlick = elapsed < 260 && Math.abs(dx) >= 32;
    if (artTouchRef.current.isHorizontal && hasAdjacent) {
      if ((dx <= -threshold || (isFlick && dx < 0)) && nextTrack) {
        commitSwipe(-1);
        return;
      }
      if ((dx >= threshold || (isFlick && dx > 0)) && prevTrack) {
        commitSwipe(1);
        return;
      }
    }
    setArtPhase('settling');
    setArtDragX(0);
    setYtSwipeVars(0);
    if (artCommitTimerRef.current) clearTimeout(artCommitTimerRef.current);
    artCommitTimerRef.current = setTimeout(() => {
      setArtPhase('idle');
    }, 190);
  };

  const handleArtClick = () => {
    if (artTouchRef.current.moved) {
      artTouchRef.current.moved = false;
      artTouchRef.current.isHorizontal = false;
      return;
    }
    togglePlay();
  };

  useEffect(() => {
    if (!showVolume) return;
    const onOutside = (e) => {
      if (volumeWrapRef.current && !volumeWrapRef.current.contains(e.target)) {
        setShowVolume(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setShowVolume(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [showVolume]);

  useEffect(() => {
    const state = location.state;
    if (!state?.id || isDemoMode()) return;

    let cancelled = false;
    setLoading(true);
    const request = state.isPlaylist
      ? apiClient.get(`playlists/${state.id}/tracks?limit=50`)
      : apiClient.get(`tracks/${state.id}`);

    request
      .then((res) => {
        if (cancelled) return;
        const items = state.isPlaylist
          ? (res.data?.items || []).map((it) => it.track).filter(Boolean)
          : [res.data];
        playTracks(items, 0, state.isPlaylist ? 'Playlist' : res.data?.name || 'Track');
        navigate('/player', { replace: true, state: null });
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [location.state]);

  if (!loading && !currentTrack) {
    return (
      <div className="screen-container">
        <div className="empty-state" style={{ marginTop: '18vh' }}>
          <FaMusic size={42} />
          <p>Nothing playing right now</p>
          <span>Pick a playlist from Library or search any song to start listening!</span>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button type="button" className="fav-play-all" onClick={() => navigate('/')}>
              Library
            </button>
            <button
              type="button"
              className="demo-btn"
              style={{ width: 'auto', padding: '0 22px' }}
              onClick={() => navigate('/search')}
            >
              Search Songs
            </button>
          </div>
        </div>
      </div>
    );
  }

  const setMnpPullY = (dy = 0, animate = false) => {
    const el = mnpRootRef.current;
    const root = document.documentElement.style;
    root.setProperty('--mnp-pull-y', `${dy}px`);
    if (dy > 0) document.body.dataset.ytSwiping = 'true';
    else delete document.body.dataset.ytSwiping;
    if (el) {
      el.style.transition = animate ? 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      el.style.transform = dy > 0 ? `translate3d(0, ${dy}px, 0)` : '';
    }
  };

  useEffect(() => {
    return () => {
      document.documentElement.style.setProperty('--mnp-pull-y', '0px');
      delete document.body.dataset.ytSwiping;
    };
  }, []);

  const handleMnpTouchStart = (e) => {
    if (sheet || e.target.closest('input[type="range"], .mnp-volume-popover')) return;
    const t = e.touches?.[0];
    if (!t) return;
    mnpPullRef.current = { active: true, x: t.clientX, y: t.clientY, t: Date.now(), locked: false, isDown: false, dy: 0 };
  };

  const handleMnpTouchMove = (e) => {
    const st = mnpPullRef.current;
    if (!st.active || sheet) return;
    const t = e.touches?.[0];
    if (!t) return;
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (!st.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      st.locked = true;
      st.isDown = dy > 0 && dy > Math.abs(dx) * 1.15;
    }
    if (st.isDown) {
      st.dy = Math.max(0, dy);
      setMnpPullY(st.dy, false);
    }
  };

  const handleMnpTouchEnd = () => {
    const st = mnpPullRef.current;
    if (!st.active) return;
    st.active = false;
    if (!st.isDown) return;
    const elapsed = Date.now() - st.t;
    const isFlick = elapsed < 260 && st.dy >= 58;
    if (st.dy >= 96 || isFlick) {
      setMnpPullY(0, false);
      closeFullPlayer();
    } else {
      setMnpPullY(0, true);
      setTimeout(() => {
        if (mnpRootRef.current) mnpRootRef.current.style.transition = '';
      }, 240);
    }
  };

  const handleSheetTouchStart = (e) => {
    e.stopPropagation();
    const t = e.touches?.[0];
    if (!t) return;
    const fromHandle = Boolean(e.target.closest('.mnp-sheet-handle, .mnp-sheet-header'));
    const scrollEl = e.target.closest('.lyrics-scroll, .queue-list') || sheetRef.current;
    sheetPullRef.current = {
      active: true,
      x: t.clientX,
      y: t.clientY,
      t: Date.now(),
      locked: false,
      isDown: false,
      dy: 0,
      fromHandle,
      scrollEl,
    };
  };

  const handleSheetTouchMove = (e) => {
    e.stopPropagation();
    const st = sheetPullRef.current;
    if (!st.active) return;
    const t = e.touches?.[0];
    if (!t) return;
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    const atTop = st.fromHandle || !st.scrollEl || st.scrollEl.scrollTop <= 0;
    if (!st.locked && (Math.abs(dx) > 7 || Math.abs(dy) > 7)) {
      st.locked = true;
      st.isDown = atTop && dy > 0 && dy > Math.abs(dx) * 1.1;
    }
    if (st.isDown && sheetRef.current) {
      st.dy = Math.max(0, dy);
      sheetRef.current.style.transition = 'none';
      sheetRef.current.style.transform = `translate3d(0, ${st.dy}px, 0)`;
    }
  };

  const handleSheetTouchEnd = (e) => {
    e.stopPropagation();
    const st = sheetPullRef.current;
    if (!st.active) return;
    st.active = false;
    const el = sheetRef.current;
    if (!st.isDown || !el) return;
    const elapsed = Date.now() - st.t;
    const isFlick = elapsed < 260 && st.dy >= 48;
    if (st.dy >= 85 || isFlick) {
      el.style.transition = 'transform 0.18s ease-out';
      el.style.transform = 'translate3d(0, 100%, 0)';
      setTimeout(() => setSheet(null), 160);
    } else {
      el.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  // ── Native Apple Music / Spotify Mobile Now Playing Experience ──
  if (isMobile && currentTrack) {
    const cover = currentTrack.album?.images?.[0]?.url || FALLBACK_COVER;
    const artists = (currentTrack.artists || []).map((a) => a.name).join(', ');
    const pct = duration ? Math.min(100, (progress / duration) * 100) : 0;
    const liked = isLiked(currentTrack.id);
    const albumRouteId = getAlbumRouteId(currentTrack);
    const repeatBadge =
      repeatMode === 'count' && repeatRemaining > 0
        ? `${repeatRemaining}`
        : repeatMode === 'one'
          ? '∞'
          : null;

    return (
      <div
        ref={mnpRootRef}
        className="screen-container mobile-now-playing"
        onTouchStart={handleMnpTouchStart}
        onTouchMove={handleMnpTouchMove}
        onTouchEnd={handleMnpTouchEnd}
        onTouchCancel={handleMnpTouchEnd}
      >
        {/* Blurred Album Art Ambient Backdrop */}
        <div
          className="mnp-backdrop"
          style={{ backgroundImage: `url("${artworkUrl(cover)}")` }}
          aria-hidden="true"
        />

        {/* Top collapse bar */}
        <div className="mnp-topbar">
          <button
            type="button"
            className="mnp-icon-btn"
            onClick={closeFullPlayer}
            aria-label="Minimize player"
          >
            <FaChevronDown size={16} />
          </button>
          <div className="mnp-header-center">
            <p className="mnp-eyebrow">NOW PLAYING</p>
            <p className="mnp-context">{queueTitle || currentTrack.album?.name || 'VibeStream'}</p>
          </div>
          <div className="mnp-icon-btn">
            <AddToPlaylistMenu track={currentTrack} />
          </div>
        </div>

        {/* Center Hero: pure in-flow 3-card swipe deck for BOTH album art and live YouTube video! */}
        <div className="mnp-hero">
          <div
            className="mnp-art-carousel-viewport"
            onTouchStart={handleArtTouchStart}
            onTouchMove={handleArtTouchMove}
            onTouchEnd={handleArtTouchEnd}
            onTouchCancel={handleArtTouchEnd}
          >
            <div ref={artStageRef} className={`mnp-artwork-stage ${isPlaying ? 'playing' : 'paused'}`}>
              <div
                className="mnp-art-glow"
                style={{ backgroundImage: `url("${artworkUrl(cover)}")` }}
                aria-hidden="true"
              />
              {(() => {
                const span = artTouchRef.current.span || 324;
                const progressRatio = Math.min(1, Math.abs(artDragX) / span);
                const prevCover = prevTrack?.album?.images?.[0]?.url || FALLBACK_COVER;
                const nextCover = nextTrack?.album?.images?.[0]?.url || FALLBACK_COVER;
                const trackClass = `mnp-art-track ${autoTransition ? 'auto-animating' : artPhase}`;
                const dragTilt = Math.max(-14, Math.min(14, artDragX * 0.048));
                const centerBaseScale = isPlaying ? 1 : 0.94;
                const centerScale = centerBaseScale - 0.12 * progressRatio;
                const centerOpacity = Math.max(0.32, 1 - 0.56 * progressRatio);

                const prevActive = artDragX > 0;
                const nextActive = artDragX < 0;

                // Side-by-side peek at rest; swiping pulls the top card off sideways while the incoming card moves in like a stack
                const sideGap = 14;
                const restOffset = span - 24 + sideGap;
                const prevX = prevActive
                  ? -restOffset * (1 - progressRatio)
                  : -restOffset - (nextActive ? 18 * progressRatio : 0);
                const prevScale = prevActive
                  ? 0.84 + 0.16 * progressRatio
                  : nextActive
                    ? 0.78
                    : 0.84;
                const prevTilt = prevActive ? -5 * (1 - progressRatio) : -5;
                const prevOpacity = prevActive
                  ? 0.55 + 0.45 * progressRatio
                  : nextActive
                    ? 0.25
                    : 0.52;

                const nextX = nextActive
                  ? restOffset * (1 - progressRatio)
                  : restOffset + (prevActive ? 18 * progressRatio : 0);
                const nextScale = nextActive
                  ? 0.84 + 0.16 * progressRatio
                  : prevActive
                    ? 0.78
                    : 0.84;
                const nextTilt = nextActive ? 5 * (1 - progressRatio) : 5;
                const nextOpacity = nextActive
                  ? 0.55 + 0.45 * progressRatio
                  : prevActive
                    ? 0.25
                    : 0.52;

                return (
                  <div className={trackClass}>
                    {prevTrack && (
                      <div
                        className="mnp-art-slide mnp-art-slide-prev"
                        aria-hidden="true"
                        style={{
                          zIndex: prevActive ? 2 : 1,
                          transform: `translate3d(${prevX}px, 0, 0) scale(${prevScale}) rotate(${prevTilt}deg)`,
                          opacity: autoTransition ? 0 : prevOpacity,
                        }}
                      >
                        <div className="mnp-artwork-wrap adjacent">
                          <img
                            src={artworkUrl(prevCover)}
                            alt=""
                            className="mnp-artwork-img"
                            draggable={false}
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_COVER;
                            }}
                          />
                          <span className="mnp-art-sheen" />
                        </div>
                        <div
                          className="mnp-art-reflection"
                          style={{ backgroundImage: `url("${artworkUrl(prevCover)}")` }}
                        />
                      </div>
                    )}

                    {nextTrack && (
                      <div
                        className="mnp-art-slide mnp-art-slide-next"
                        aria-hidden="true"
                        style={{
                          zIndex: nextActive ? 2 : 1,
                          transform: `translate3d(${nextX}px, 0, 0) scale(${nextScale}) rotate(${nextTilt}deg)`,
                          opacity: autoTransition ? 0 : nextOpacity,
                        }}
                      >
                        <div className="mnp-artwork-wrap adjacent">
                          <img
                            src={artworkUrl(nextCover)}
                            alt=""
                            className="mnp-artwork-img"
                            draggable={false}
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_COVER;
                            }}
                          />
                          <span className="mnp-art-sheen" />
                        </div>
                        <div
                          className="mnp-art-reflection"
                          style={{ backgroundImage: `url("${artworkUrl(nextCover)}")` }}
                        />
                      </div>
                    )}

                    <div
                      key={currentTrack.id}
                      className={`mnp-art-slide mnp-art-slide-center ${
                        autoTransition
                          ? autoTransition.dir === -1
                            ? 'mnp-auto-in-from-right'
                            : 'mnp-auto-in-from-left'
                          : ''
                      }`}
                      style={{
                        zIndex: 3,
                        transform: autoTransition
                          ? undefined
                          : `translate3d(${artDragX}px, ${Math.abs(artDragX) * 0.03}px, 0) scale(${centerScale}) rotate(${dragTilt}deg)`,
                        opacity: autoTransition ? undefined : centerOpacity,
                      }}
                    >
                      {ytTrack ? (
                        <div className="yt-inline-slot-mobile" data-yt-slot="mobile" />
                      ) : (
                        <>
                          <button
                            type="button"
                            className={`mnp-artwork-wrap ${isPlaying ? 'playing' : 'paused'}`}
                            onClick={handleArtClick}
                            aria-label={isPlaying ? 'Pause' : 'Play'}
                          >
                            <img
                              src={artworkUrl(cover)}
                              alt={currentTrack.name}
                              className="mnp-artwork-img"
                              draggable={false}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_COVER;
                              }}
                            />
                            <span className="mnp-art-sheen" aria-hidden="true" />
                            {!isPlaying && (
                              <span className="mnp-art-paused-badge" aria-hidden="true">
                                <IoMdPlay size={30} style={{ marginLeft: 3 }} />
                              </span>
                            )}
                          </button>
                          <div
                            className={`mnp-art-reflection ${isPlaying ? 'playing' : 'paused'}`}
                            style={{ backgroundImage: `url("${artworkUrl(cover)}")` }}
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </div>

                    {autoTransition && (
                      <div
                        key={`out-${autoTransition.key}`}
                        className={`mnp-art-slide mnp-auto-outgoing ${
                          autoTransition.dir === -1 ? 'mnp-auto-out-left' : 'mnp-auto-out-right'
                        }`}
                        aria-hidden="true"
                        style={{ zIndex: 4 }}
                      >
                        <div className="mnp-artwork-wrap adjacent">
                          <img
                            src={artworkUrl(autoTransition.cover)}
                            alt=""
                            className="mnp-artwork-img"
                            draggable={false}
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_COVER;
                            }}
                          />
                          <span className="mnp-art-sheen" />
                        </div>
                        <div
                          className="mnp-art-reflection"
                          style={{ backgroundImage: `url("${artworkUrl(autoTransition.cover)}")` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
          <p className="mnp-art-hint">
            {hasAdjacent ? 'Swipe to skip · ' : ''}Tap to {isPlaying ? 'pause' : 'play'}
          </p>
        </div>

        {/* Title + Artist + Heart */}
        <div className="mnp-meta-row">
          <div className="mnp-meta-text">
            <p className="mnp-title">{currentTrack.name}</p>
            <ArtistLinks
              artists={currentTrack.artists}
              className="mnp-artist"
              separator=", "
              onBeforeNavigate={closeFullPlayer}
            />
          </div>
          <div className="mnp-meta-actions">
            {albumRouteId && (
              <button
                type="button"
                className="mnp-icon-btn"
                onClick={() => {
                  closeFullPlayer();
                  navigate(`/album/${albumRouteId}`);
                }}
                aria-label="Go to album"
                title={currentTrack.album?.name ? `Go to ${currentTrack.album.name}` : 'Go to album'}
              >
                <FaCompactDisc size={16} />
              </button>
            )}
            <button
              type="button"
              className={`mnp-icon-btn ${liked ? 'liked' : ''}`}
              onClick={() => toggleLike(currentTrack)}
              aria-label="Toggle like"
            >
              {liked ? <FaHeart size={16} /> : <FaRegHeart size={16} />}
            </button>
          </div>
        </div>

        {/* Full-width Wavy Timeline */}
        <div className="mnp-timeline">
          <WavyTimeline
            progress={progress}
            duration={duration}
            isPlaying={isPlaying}
            isLoading={isLoading}
            onSeek={seekTo}
          />
          <div className="mnp-times">
            <span>{formatTime(progress)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Perfectly Centered 5-Slot Transport Row */}
        <div className="mnp-transport">
          <button
            type="button"
            className={`mnp-ctrl-btn ${isShuffle ? 'active' : ''}`}
            onClick={toggleShuffle}
            aria-label="Shuffle"
          >
            <IoMdShuffle size={22} />
          </button>

          <button
            type="button"
            className="mnp-ctrl-btn"
            onClick={handlePrev}
            aria-label="Previous"
          >
            <IoMdSkipBackward size={28} />
          </button>

          <button
            type="button"
            className={`mnp-play-btn ${isLoading ? 'loading' : ''}`}
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isLoading ? (
              <span className="btn-loader-ring" />
            ) : isPlaying ? (
              <IoMdPause size={30} />
            ) : (
              <IoMdPlay size={30} style={{ marginLeft: 3 }} />
            )}
          </button>

          <button
            type="button"
            className="mnp-ctrl-btn"
            onClick={() => handleNext(false)}
            aria-label="Next"
          >
            <IoMdSkipForward size={28} />
          </button>

          <button
            type="button"
            className={`mnp-ctrl-btn ${repeatMode === 'count' || repeatMode === 'one' ? 'active' : ''}`}
            onClick={bumpRepeatSong}
            aria-label="Repeat Song"
          >
            <MdRepeatOne size={24} />
            {repeatBadge && <span className="repeat-one-dot">{repeatBadge}</span>}
          </button>
        </div>

        {/* Bottom Sheet Bar: Lyrics · Up Next · More · Volume/Mute */}
        <div className="mnp-bottom-bar" ref={volumeWrapRef}>
          {showVolume && (
            <div className="mnp-volume-popover" role="dialog" aria-label="Volume control">
              <button
                type="button"
                className="mnp-vol-mute-btn"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? <IoMdVolumeOff size={18} /> : <IoMdVolumeHigh size={18} />}
              </button>
              {ytTrack ? (
                <span className="mnp-vol-hw-note">
                  {isMuted || volume === 0 ? 'Muted — tap speaker to unmute' : 'Use your device volume buttons'}
                </span>
              ) : (
                <>
                  <input
                    type="range"
                    className="mnp-vol-slider"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onInput={(e) => setVolume(Number(e.target.value))}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Volume"
                  />
                  <span className="mnp-vol-pct">{Math.round((isMuted ? 0 : volume) * 100)}%</span>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            className={`mnp-tab-btn ${sheet === 'lyrics' ? 'active' : ''}`}
            onClick={() => {
              setShowVolume(false);
              setSheet(sheet === 'lyrics' ? null : 'lyrics');
            }}
          >
            <MdLyrics size={16} /> Lyrics
          </button>
          <button
            type="button"
            className={`mnp-tab-btn ${sheet === 'queue' ? 'active' : ''}`}
            onClick={() => {
              setShowVolume(false);
              setSheet(sheet === 'queue' ? null : 'queue');
            }}
          >
            <FaListUl size={13} /> Up Next
          </button>
          <button
            type="button"
            className={`mnp-tab-btn ${sheet === 'more' ? 'active' : ''}`}
            onClick={() => {
              setShowVolume(false);
              setSheet(sheet === 'more' ? null : 'more');
            }}
          >
            <FaCompass size={14} /> More
          </button>
          <button
            type="button"
            className={`mnp-tab-btn ${(showVolume || isMuted || volume === 0) ? 'active' : ''}`}
            onClick={() => {
              if (ytTrack) toggleMute();
              else setShowVolume((v) => !v);
            }}
            aria-label={ytTrack ? (isMuted || volume === 0 ? 'Unmute' : 'Mute') : 'Volume'}
            aria-expanded={!ytTrack ? showVolume : undefined}
          >
            {isMuted || volume === 0 ? <IoMdVolumeOff size={18} /> : <IoMdVolumeHigh size={18} />}
          </button>
        </div>

        {/* Slide-Up Overlay Sheet */}
        {sheet && (
          <div className="mnp-sheet-backdrop" onClick={() => setSheet(null)}>
            <div
              ref={sheetRef}
              className="mnp-sheet"
              onClick={(e) => e.stopPropagation()}
              onTouchStart={handleSheetTouchStart}
              onTouchMove={handleSheetTouchMove}
              onTouchEnd={handleSheetTouchEnd}
              onTouchCancel={handleSheetTouchEnd}
            >
              <div className="mnp-sheet-handle" />
              <div className="mnp-sheet-header">
                <p className="mnp-sheet-title">
                  {sheet === 'lyrics' ? 'Lyrics' : sheet === 'queue' ? 'Up Next' : 'Recommended & Library'}
                </p>
                <button type="button" className="mnp-icon-btn" onClick={() => setSheet(null)}>
                  <FaTimes size={13} />
                </button>
              </div>
              {sheet === 'lyrics' && <LyricsPanel embedded />}
              {sheet === 'queue' && <Queue />}
              {sheet === 'more' && <Widgets artistId={currentTrack?.artists?.[0]?.id} />}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Desktop Studio Two-Column Player ──
  return (
    <div className="screen-container player-screen">
      <div className="left-player-body">
        <AudioPlayer />
        <Widgets artistId={currentTrack?.artists?.[0]?.id} />
      </div>
      <div className="right-player-body">
        <SongCard track={currentTrack} />
        <Queue />
      </div>
    </div>
  );
};

export default Player;
