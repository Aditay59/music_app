import { artworkUrl } from '../utils/providerAssets';
import { FaTimes, FaInfinity } from 'react-icons/fa';
import { usePlayer } from '../context/PlayerContext';
import { FALLBACK_COVER, formatTime, isDemoMode } from '../Spotify/Spotify';
import '../styles/queue.css';

const Queue = () => {
  const {
    queue,
    queueTitle,
    currentIndex,
    setCurrentIndex,
    removeFromQueue,
    isPlaying,
    autoplay,
    isLoadingAutoplay,
    toggleAutoplay,
  } = usePlayer();

  return (
    <div className="queue-container">
      <div className="queue">
        <div className="queue-head">
          <div>
            <p className="upNext">Up Next</p>
            <span className="queue-count">
              {queueTitle ? `${queueTitle} · ` : ''}
              {queue.length} tracks
            </span>
          </div>

          {isDemoMode() && (
            <button
              type="button"
              className={`autoplay-pill ${autoplay ? 'active' : ''}`}
              onClick={toggleAutoplay}
              title="Automatically add similar songs when queue ends"
            >
              <FaInfinity size={11} /> Autoplay
            </button>
          )}
        </div>

        <div className="queue-list">
          {queue.length === 0 ? (
            <p className="queue-empty">Queue is empty.</p>
          ) : (
            queue.map((track, index) => {
              const active = index === currentIndex;
              return (
                <div
                  key={`${track.id}-${index}`}
                  className={`queue-item ${active ? 'active' : ''}`}
                  onClick={() => setCurrentIndex(index)}
                >
                  <img
                    src={artworkUrl(track.album?.images?.[0]?.url || FALLBACK_COVER)}
                    alt={track.name}
                    className="queue-thumb"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_COVER;
                    }}
                  />
                  <div className="queue-meta">
                    <p className="trackName">
                      {active && isPlaying ? '♪ ' : ''}
                      {track.name}
                    </p>
                    <p className="queue-artist">
                      {(track.artists || []).map((a) => a.name).join(', ')}
                    </p>
                  </div>
                  <span className="queue-dur">
                    {formatTime((track.full_duration_ms || track.duration_ms || 30000) / 1000)}
                  </span>
                  {queue.length > 1 && (
                    <button
                      type="button"
                      className="queue-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFromQueue(index);
                      }}
                      title="Remove from queue"
                    >
                      <FaTimes size={10} />
                    </button>
                  )}
                </div>
              );
            })
          )}
          {isLoadingAutoplay && (
            <p className="autoplay-loading">Finding similar tracks…</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Queue;
