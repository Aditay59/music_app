import { artworkUrl } from '../utils/providerAssets';
import { useRef, useState } from 'react';
import {
  IoMdPause,
  IoMdPlay,
  IoMdSkipBackward,
  IoMdSkipForward,
  IoMdVolumeHigh,
  IoMdVolumeOff,
} from 'react-icons/io';
import { FaHeart, FaRegHeart, FaExpandAlt } from 'react-icons/fa';
import { usePlayer } from '../context/PlayerContext';
import { FALLBACK_COVER, formatTime } from '../Spotify/Spotify';
import ArtistLinks from './ArtistLinks';
import '../styles/miniplayer.css';

const MiniPlayer = () => {
  const {
    currentTrack,
    openFullPlayer,
    isPlaying,
    isLoading,
    progress,
    duration,
    volume,
    isMuted,
    useEmbed,
    isLiked,
    togglePlay,
    handleNext,
    handlePrev,
    seekTo,
    setVolume,
    toggleMute,
    toggleLike,
  } = usePlayer();

  const [dragStyle, setDragStyle] = useState(null);
  const swipeRef = useRef({
    active: false,
    x: 0,
    y: 0,
    t: 0,
    axis: null, // 'x' | 'y'
    dx: 0,
    dy: 0,
    moved: false,
  });
  const suppressClickRef = useRef(false);

  if (!currentTrack) return null;

  const cover = currentTrack.album?.images?.[0]?.url || FALLBACK_COVER;
  const liked = isLiked(currentTrack.id);
  const pct = duration ? Math.min(100, (progress / duration) * 100) : 0;
  const isInitialLoading = isLoading && progress <= 0.1;
  const isSeekBuffering = isLoading && progress > 0.1;

  const onTouchStart = (e) => {
    if (window.innerWidth > 720) return;
    if (e.target.closest('input, button')) return;
    const t = e.touches?.[0];
    if (!t) return;
    swipeRef.current = {
      active: true,
      x: t.clientX,
      y: t.clientY,
      t: Date.now(),
      axis: null,
      dx: 0,
      dy: 0,
      moved: false,
    };
  };

  const onTouchMove = (e) => {
    const st = swipeRef.current;
    if (!st.active) return;
    const t = e.touches?.[0];
    if (!t) return;
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (!st.axis && (Math.abs(dx) > 7 || Math.abs(dy) > 7)) {
      st.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }
    if (!st.axis) return;
    st.dx = dx;
    st.dy = dy;
    st.moved = true;

    if (st.axis === 'x') {
      const clamped = Math.max(-110, Math.min(110, dx));
      setDragStyle({
        transform: `translate3d(${clamped}px, 0, 0)`,
        opacity: Math.max(0.55, 1 - Math.abs(clamped) / 220),
        transition: 'none',
      });
    } else if (dy < 0) {
      const lift = Math.max(-72, dy * 0.6);
      setDragStyle({
        transform: `translate3d(0, ${lift}px, 0)`,
        transition: 'none',
      });
    }
  };

  const onTouchEnd = () => {
    const st = swipeRef.current;
    if (!st.active) return;
    st.active = false;
    const elapsed = Date.now() - st.t;
    setDragStyle(null);

    if (!st.moved || !st.axis) return;

    if (st.axis === 'x') {
      const isFlick = elapsed < 260 && Math.abs(st.dx) >= 30;
      if (st.dx <= -48 || (isFlick && st.dx < 0)) {
        suppressClickRef.current = true;
        handleNext(false);
        setTimeout(() => { suppressClickRef.current = false; }, 220);
      } else if (st.dx >= 48 || (isFlick && st.dx > 0)) {
        suppressClickRef.current = true;
        handlePrev();
        setTimeout(() => { suppressClickRef.current = false; }, 220);
      }
    } else if (st.axis === 'y') {
      const isUpFlick = elapsed < 260 && st.dy <= -24;
      if (st.dy <= -38 || isUpFlick) {
        suppressClickRef.current = true;
        openFullPlayer();
        setTimeout(() => { suppressClickRef.current = false; }, 220);
      }
    }
  };

  return (
    <div
      className={`miniplayer ${isLoading ? 'is-loading' : ''}`}
      style={dragStyle || undefined}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <div
        className="mini-left"
        onClick={() => {
          if (suppressClickRef.current) return;
          openFullPlayer();
        }}
      >
        <img
          src={artworkUrl(cover)}
          alt={currentTrack.name}
          className="mini-cover"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_COVER;
          }}
        />
        <div className="mini-meta">
          <p className="mini-title">{currentTrack.name}</p>
          <ArtistLinks artists={currentTrack.artists} className="mini-artist" separator=", " />
        </div>
        <button
          type="button"
          className={`mini-icon-btn ${liked ? 'liked' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleLike(currentTrack);
          }}
          title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
        >
          {liked ? <FaHeart size={14} /> : <FaRegHeart size={14} />}
        </button>
      </div>

      <div className="mini-center">
        <div className="mini-controls">
          <button
            type="button"
            className="mini-icon-btn tip-btn"
            onClick={handlePrev}
            data-tooltip="Previous"
            aria-label="Previous"
          >
            <IoMdSkipBackward size={19} />
          </button>
          <button
            type="button"
            className={`mini-play-btn tip-btn ${isLoading ? 'loading' : ''}`}
            onClick={() => (useEmbed ? openFullPlayer() : togglePlay())}
            data-tooltip={isLoading ? 'Loading…' : useEmbed ? 'Open Embed' : isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isLoading ? 'Loading' : isPlaying ? 'Pause' : 'Play'}
          >
            {isLoading ? (
              <span className="btn-loader-ring small" />
            ) : isPlaying ? (
              <IoMdPause size={18} />
            ) : (
              <IoMdPlay size={18} style={{ marginLeft: 2 }} />
            )}
          </button>
          <button
            type="button"
            className="mini-icon-btn tip-btn"
            onClick={() => handleNext(false)}
            data-tooltip="Next"
            aria-label="Next"
          >
            <IoMdSkipForward size={19} />
          </button>
        </div>

        <div className="mini-progress-row">
          <span className="mini-time">{formatTime(progress)}</span>
          <input
            type="range"
            className={`mini-range ${isInitialLoading ? 'is-loading' : ''} ${isSeekBuffering ? 'is-seeking' : ''}`}
            min={0}
            max={duration || 30}
            step={0.1}
            value={progress}
            disabled={useEmbed}
            onChange={(e) => seekTo(Number(e.target.value))}
            style={{ '--pct': `${pct}%` }}
          />
          <span className="mini-time">{formatTime(duration)}</span>
        </div>
      </div>

      <div className="mini-right">
        {useEmbed && (
          <button
            type="button"
            className="mini-embed-pill"
            onClick={openFullPlayer}
          >
            Open Embed
          </button>
        )}
        <button
          type="button"
          className="mini-icon-btn tip-btn"
          onClick={toggleMute}
          data-tooltip={isMuted || volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
          aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
        >
          {isMuted || volume === 0 ? <IoMdVolumeOff size={18} /> : <IoMdVolumeHigh size={18} />}
        </button>
        <input
          type="range"
          className="mini-range mini-volume"
          min={0}
          max={1}
          step={0.02}
          value={isMuted ? 0 : volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          style={{ '--pct': `${(isMuted ? 0 : volume) * 100}%` }}
        />
        <button
          type="button"
          className="mini-icon-btn tip-btn"
          onClick={openFullPlayer}
          data-tooltip="Expand Player"
          aria-label="Open Full Player"
        >
          <FaExpandAlt size={13} />
        </button>
      </div>
    </div>
  );
};

export default MiniPlayer;
