import { useEffect, useRef, useState } from 'react';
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
import Queue from '../components/Queue';
import LyricsPanel from '../components/LyricsPanel';
import SongCard from '../components/SongCard';
import Widgets from '../components/Widgets';
import '../styles/globalStyles.css';
import '../styles/player.css';
import '../styles/mobileplayer.css';

function supportsSoftwareVolume() {
  if (typeof Audio === 'undefined') return true;
  try {
    const test = new Audio();
    test.volume = 0.5;
    return Math.abs(test.volume - 0.5) < 0.05;
  } catch {
    return false;
  }
}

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
    currentTrack,
    closeFullPlayer,
    queueTitle,
    isPlaying,
    isLoading,
    progress,
    duration,
    volume,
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
  const [showVolume, setShowVolume] = useState(false);
  const [canSetVolume] = useState(() => supportsSoftwareVolume());
  const volumeWrapRef = useRef(null);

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
      <div className="screen-container mobile-now-playing">
        {/* Blurred Album Art Ambient Backdrop */}
        <div
          className="mnp-backdrop"
          style={{ backgroundImage: `url("${cover}")` }}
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

        {/* Center Hero Vinyl */}
        <div className="mnp-hero">
          <ProgressCircle
            percentage={pct}
            duration={duration}
            isPlaying={isPlaying}
            isLoading={isLoading}
            image={cover}
            size={252}
            onSeek={seekTo}
            onTogglePlay={togglePlay}
          />
        </div>

        {/* Title + Artist + Heart */}
        <div className="mnp-meta-row">
          <div className="mnp-meta-text">
            <p className="mnp-title">{currentTrack.name}</p>
            {(() => {
              const primaryArtist = currentTrack.artists?.[0]?.name || '';
              const clickable =
                Boolean(primaryArtist) &&
                primaryArtist !== 'Local File' &&
                primaryArtist !== 'Unknown Artist';
              return clickable ? (
                <button
                  type="button"
                  className="mnp-artist artist-link-btn"
                  onClick={() => {
                    closeFullPlayer();
                    navigate('/search', { state: { q: primaryArtist } });
                  }}
                  title={`View popular songs by ${primaryArtist}`}
                >
                  {artists}
                </button>
              ) : (
                <p className="mnp-artist">{artists || 'Unknown Artist'}</p>
              );
            })()}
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
          {canSetVolume && showVolume && (
            <div className="mnp-volume-popover" role="dialog" aria-label="Volume control">
              <button
                type="button"
                className="mnp-vol-mute-btn"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? <IoMdVolumeOff size={18} /> : <IoMdVolumeHigh size={18} />}
              </button>
              <input
                type="range"
                className="mnp-vol-slider"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
              />
              <span className="mnp-vol-pct">{Math.round((isMuted ? 0 : volume) * 100)}%</span>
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
            className={`mnp-tab-btn ${(canSetVolume ? showVolume : isMuted || volume === 0) ? 'active' : ''}`}
            onClick={() => {
              // On iOS Safari/PWA, audio.volume is locked by hardware — tap toggles real audio.muted directly!
              if (canSetVolume) setShowVolume((v) => !v);
              else toggleMute();
            }}
            aria-label={canSetVolume ? 'Volume' : isMuted || volume === 0 ? 'Unmute' : 'Mute'}
            aria-expanded={canSetVolume ? showVolume : undefined}
          >
            {isMuted || volume === 0 ? <IoMdVolumeOff size={18} /> : <IoMdVolumeHigh size={18} />}
          </button>
        </div>

        {/* Slide-Up Overlay Sheet */}
        {sheet && (
          <div className="mnp-sheet-backdrop" onClick={() => setSheet(null)}>
            <div className="mnp-sheet" onClick={(e) => e.stopPropagation()}>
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
