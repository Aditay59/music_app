import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaHeart, FaPlay, FaSearch } from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, extractSpotifyError, formatTime, isDemoMode } from '../Spotify/Spotify';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import AddToPlaylistMenu from '../components/AddToPlaylistMenu';
import '../styles/globalStyles.css';
import '../styles/favourites.css';

const Favourites = ({ onSwitchToFree }) => {
  const navigate = useNavigate();
  const { likedTracks: localLiked } = useLocalLibrary();
  const { playTracks, currentTrack, isPlaying, toggleLike } = usePlayer();
  const free = isDemoMode();

  const [spotifyLiked, setSpotifyLiked] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(!free);
  const [error, setError] = useState('');

  useEffect(() => {
    if (free) {
      setLoading(false);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    apiClient
      .get('me/tracks?limit=50')
      .then((res) => {
        if (cancelled) return;
        const tracks = (res.data?.items || []).map((item) => item.track).filter(Boolean);
        setSpotifyLiked(tracks);
      })
      .catch((err) => {
        if (!cancelled) {
          const { status, detail } = extractSpotifyError(err);
          setError(`Spotify API (${status || 'error'}): ${detail}`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [free]);

  const liked = free ? localLiked : spotifyLiked;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return liked;
    return liked.filter(
      (t) =>
        t.name?.toLowerCase().includes(q) ||
        (t.artists || []).some((a) => a.name?.toLowerCase().includes(q)) ||
        t.album?.name?.toLowerCase().includes(q)
    );
  }, [liked, filter]);

  const handlePlay = (idx) => {
    playTracks(filtered, idx, 'Liked Songs');
  };

  return (
    <div className="screen-container">
      <div className="fav-hero">
        <div className="fav-hero-icon">
          <FaHeart size={34} />
        </div>
        <div className="fav-hero-meta">
          <span className="fav-pill">PLAYLIST</span>
          <h1 className="screen-title">Liked Songs</h1>
          <p className="screen-subtitle">
            {liked.length} track{liked.length === 1 ? '' : 's'} saved
            {free ? ' locally on this device' : ''}
          </p>
        </div>
        {filtered.length > 0 && (
          <button
            type="button"
            className="fav-play-all"
            onClick={() => handlePlay(0)}
          >
            <FaPlay size={14} style={{ marginLeft: 2 }} /> Play All
          </button>
        )}
      </div>

      {error && (
        <div className="error-banner" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span>{error}</span>
          {onSwitchToFree && (
            <button
              type="button"
              className="fav-play-all"
              style={{ padding: '8px 16px', fontSize: '0.82rem' }}
              onClick={onSwitchToFree}
            >
              Switch to Free Mode
            </button>
          )}
        </div>
      )}

      {liked.length > 0 && (
        <div className="search-bar-wrap fav-filter">
          <FaSearch className="search-icon" size={14} />
          <input
            className="search-input"
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter liked songs…"
          />
        </div>
      )}

      {loading ? (
        <div className="track-table">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="track-row skeleton" style={{ height: 56, marginBottom: 8 }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <FaHeart size={32} />
          <p>{filter ? 'No matching liked songs' : 'No liked songs yet'}</p>
          <span>Tap the heart icon on any song in Search, Library, or the Player to save it here.</span>
          {!filter && (
            <button
              type="button"
              className="fav-play-all"
              style={{ marginTop: 10 }}
              onClick={() => navigate('/search')}
            >
              Find Songs
            </button>
          )}
        </div>
      ) : (
        <div className="track-table">
          <div className="track-table-head">
            <span>#</span>
            <span>Title</span>
            <span className="col-album">Album</span>
            <span className="col-date">Released</span>
            <span className="col-dur">Time</span>
          </div>
          {filtered.map((track, idx) => {
            const active = currentTrack?.id === track.id;
            return (
              <div
                key={track.id || idx}
                className={`track-row ${active ? 'active' : ''}`}
                onClick={() => handlePlay(idx)}
              >
                <span className="track-idx">
                  {active && isPlaying ? '♪' : idx + 1}
                </span>
                <div className="track-main">
                  <img
                    src={artworkUrl(track.album?.images?.[0]?.url || FALLBACK_COVER)}
                    alt={track.name}
                    className="track-thumb"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_COVER;
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <p className="track-row-title">{track.name}</p>
                    <p className="track-row-artist">
                      {(track.artists || []).map((a) => a.name).join(', ')}
                    </p>
                  </div>
                </div>
                <span className="col-album track-muted">{track.album?.name}</span>
                <span className="col-date track-muted">
                  {track.album?.release_date?.slice(0, 4) || '—'}
                </span>
                <div className="col-dur track-actions">
                  <span className="track-muted">
                    {formatTime((track.full_duration_ms || track.duration_ms || 30000) / 1000)}
                  </span>
                  {free && <AddToPlaylistMenu track={track} />}
                  <button
                    type="button"
                    className="card-like-btn liked"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(track);
                    }}
                    title="Remove from Liked Songs"
                  >
                    <FaHeart size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Favourites;
