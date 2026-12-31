import { useNavigate } from 'react-router-dom';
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
import '../styles/miniplayer.css';

const MiniPlayer = () => {
  const navigate = useNavigate();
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

  if (!currentTrack) return null;

  const cover = currentTrack.album?.images?.[0]?.url || FALLBACK_COVER;
  const artists = (currentTrack.artists || []).map((a) => a.name).join(', ');
  const primaryArtist = currentTrack.artists?.[0]?.name || '';
  const canLinkArtist =
    Boolean(primaryArtist) && primaryArtist !== 'Local File' && primaryArtist !== 'Unknown Artist';
  const liked = isLiked(currentTrack.id);
  const pct = duration ? Math.min(100, (progress / duration) * 100) : 0;
  const isInitialLoading = isLoading && progress <= 0.1;
  const isSeekBuffering = isLoading && progress > 0.1;

  return (
    <div className={`miniplayer ${isLoading ? 'is-loading' : ''}`}>
      <div className="mini-left" onClick={openFullPlayer}>
        <img
          src={cover}
          alt={currentTrack.name}
          className="mini-cover"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_COVER;
          }}
        />
        <div className="mini-meta">
          <p className="mini-title">{currentTrack.name}</p>
          {canLinkArtist ? (
            <button
              type="button"
              className="mini-artist artist-link-btn"
              onClick={(e) => {
                e.stopPropagation();
                navigate('/search', { state: { q: primaryArtist } });
              }}
              title={`View popular songs by ${primaryArtist}`}
            >
              {artists}
            </button>
          ) : (
            <p className="mini-artist">{artists || 'Unknown Artist'}</p>
          )}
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
