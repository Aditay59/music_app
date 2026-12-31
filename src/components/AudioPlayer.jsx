import { useNavigate } from 'react-router-dom';
import { FaHeart, FaRegHeart, FaSpotify, FaCompressAlt, FaCompactDisc } from 'react-icons/fa';
import { IoMdVolumeHigh, IoMdVolumeOff } from 'react-icons/io';
import ProgressCircle from './ProgressCircle';
import WavyTimeline from './WavyTimeline';
import Controls from './Controls';
import { usePlayer } from '../context/PlayerContext';
import { FALLBACK_COVER, formatTime, getAlbumRouteId, isDemoMode } from '../Spotify/Spotify';
import AddToPlaylistMenu from './AddToPlaylistMenu';
import '../styles/audioplayer.css';

const AudioPlayer = () => {
  const navigate = useNavigate();
  const {
    currentTrack,
    closeFullPlayer,
    isPlaying,
    isLoading,
    progress,
    duration,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    repeatRemaining,
    useEmbed,
    setUseEmbed,
    audioError,
    isLiked,
    togglePlay,
    handleNext,
    handlePrev,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    bumpRepeatSong,
    toggleLike,
  } = usePlayer();

  if (!currentTrack) return null;

  const cover = currentTrack.album?.images?.[0]?.url || FALLBACK_COVER;
  const artists = (currentTrack.artists || []).map((a) => a.name).join(' · ');
  const pct = duration ? Math.min(100, (progress / duration) * 100) : 0;
  const liked = isLiked(currentTrack.id);
  const albumRouteId = getAlbumRouteId(currentTrack);

  const handleGoToAlbum = () => {
    if (!albumRouteId) return;
    closeFullPlayer();
    navigate(`/album/${albumRouteId}`);
  };

  const primaryArtist = currentTrack.artists?.[0]?.name || '';
  const handleGoToArtist = () => {
    if (!primaryArtist || primaryArtist === 'Local File' || primaryArtist === 'Unknown Artist') return;
    closeFullPlayer();
    navigate('/search', { state: { q: primaryArtist } });
  };
  const canLinkArtist =
    Boolean(primaryArtist) && primaryArtist !== 'Local File' && primaryArtist !== 'Unknown Artist';

  return (
    <div className="player-body">
      <div className="player-left-body">
        <ProgressCircle
          percentage={useEmbed ? 100 : pct}
          duration={duration}
          isPlaying={isPlaying && !useEmbed}
          isLoading={isLoading && !useEmbed}
          image={cover}
          size={240}
          onSeek={!useEmbed ? seekTo : undefined}
          onTogglePlay={!useEmbed ? togglePlay : undefined}
        />
      </div>

      <div className="player-right-body">
        <div className="player-title-row">
          <div className="player-title-wrap">
            <div className="song-title-tip-wrap" data-tooltip={currentTrack.name}>
              <p className="song-title">{currentTrack.name}</p>
            </div>
            {canLinkArtist ? (
              <button
                type="button"
                className="song-artist artist-link-btn"
                onClick={handleGoToArtist}
                title={`View popular songs by ${primaryArtist}`}
              >
                {artists}
              </button>
            ) : (
              <p className="song-artist" title={artists || 'Unknown Artist'}>
                {artists || 'Unknown Artist'}
              </p>
            )}
          </div>
          <div className="player-title-actions">
            {albumRouteId && (
              <button
                type="button"
                className="player-chip-btn tip-btn"
                onClick={handleGoToAlbum}
                data-tooltip={`Go to Album${currentTrack.album?.name ? `: ${currentTrack.album.name}` : ''}`}
                aria-label="Go to Album"
              >
                <FaCompactDisc size={14} />
              </button>
            )}
            {isDemoMode() && (
              <div className="player-chip-btn" title="Add to playlist">
                <AddToPlaylistMenu track={currentTrack} />
              </div>
            )}
            <button
              type="button"
              className={`player-chip-btn ${liked ? 'liked' : ''}`}
              onClick={() => toggleLike(currentTrack)}
              title={liked ? 'Remove from Liked Songs' : 'Like Song'}
            >
              {liked ? <FaHeart size={15} /> : <FaRegHeart size={15} />}
            </button>
            <button
              type="button"
              className="player-chip-btn tip-btn"
              onClick={closeFullPlayer}
              data-tooltip="Minimize to Mini-Player"
              aria-label="Minimize to Mini-Player"
            >
              <FaCompressAlt size={13} />
            </button>
          </div>
        </div>

        {useEmbed ? (
          <div className="embed-wrap">
            <div className="embed-note">
              <FaSpotify size={13} color="#1db954" />
              <span>
                {audioError ||
                  'Playing via official Spotify Embed (Spotify restricts raw 30s MP3 preview URLs on newer apps).'}
              </span>
              {currentTrack.preview_url && (
                <button
                  type="button"
                  className="embed-switch-btn"
                  onClick={() => setUseEmbed(false)}
                >
                  Use Custom Player
                </button>
              )}
            </div>
            <iframe
              key={currentTrack.id}
              title={currentTrack.name}
              src={`https://open.spotify.com/embed/track/${currentTrack.id}?utm_source=generator&theme=0`}
              width="100%"
              height="152"
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              style={{ borderRadius: 14 }}
            />
            <div className="embed-nav-row">
              <Controls
                isPlaying={false}
                togglePlay={() => {}}
                handleNext={handleNext}
                handlePrev={handlePrev}
                isShuffle={isShuffle}
                toggleShuffle={toggleShuffle}
                repeatMode={repeatMode}
                repeatRemaining={repeatRemaining}
                cycleRepeat={cycleRepeat}
                bumpRepeatSong={bumpRepeatSong}
                compact
              />
            </div>
          </div>
        ) : (
          <div className="player-right-bottom">
            <div className="song-duration">
              <span className="duration">{formatTime(progress)}</span>
              <WavyTimeline
                progress={progress}
                duration={duration}
                isPlaying={isPlaying}
                isLoading={isLoading}
                onSeek={seekTo}
              />
              <span className="duration">{formatTime(duration)}</span>
            </div>

            <div className="controls-volume-row">
              <Controls
                isPlaying={isPlaying}
                isLoading={isLoading}
                togglePlay={togglePlay}
                handleNext={handleNext}
                handlePrev={handlePrev}
                isShuffle={isShuffle}
                toggleShuffle={toggleShuffle}
                repeatMode={repeatMode}
                repeatRemaining={repeatRemaining}
                cycleRepeat={cycleRepeat}
                bumpRepeatSong={bumpRepeatSong}
              />

              <div className="volume-box">
                <button
                  type="button"
                  className="mini-icon-btn tip-btn"
                  onClick={toggleMute}
                  data-tooltip={isMuted || volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
                  aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                >
                  {isMuted || volume === 0 ? (
                    <IoMdVolumeOff size={18} />
                  ) : (
                    <IoMdVolumeHigh size={18} />
                  )}
                </button>
                <input
                  type="range"
                  className="seek-slider volume-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  style={{ '--pct': `${(isMuted ? 0 : volume) * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AudioPlayer;
