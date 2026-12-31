import { useEffect, useState } from 'react';
import { FaSearch, FaPlay, FaTimes, FaHeart, FaRegHeart } from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, extractSpotifyError, formatTime, isDemoMode } from '../Spotify/Spotify';
import { searchITunesTracks } from '../services/itunesApi';
import { fetchTrendingAudius, searchAudiusTracks } from '../services/audiusApi';
import { usePlayer } from '../context/PlayerContext';
import AddToPlaylistMenu from '../components/AddToPlaylistMenu';
import '../styles/globalStyles.css';
import '../styles/search.css';

const RECENT_KEY = 'vs_recent_searches';
const QUICK_MOODS = ['Arijit Singh', 'The Weeknd', 'Daft Punk', 'Lo-fi Chill', 'Travis Scott', 'Electronic'];

const Search = ({ onSwitchToFree }) => {
  const { playTracks, isLiked, toggleLike } = usePlayer();
  const free = isDemoMode();

  const [query, setQuery] = useState('');
  const [audiusTracks, setAudiusTracks] = useState([]);
  const [itunesTracks, setItunesTracks] = useState([]);
  const [spotifyTracks, setSpotifyTracks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [recent, setRecent] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const saveRecent = (q) => {
    const clean = q.trim();
    if (!clean) return;
    setRecent((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const removeRecent = (item) => {
    setRecent((prev) => {
      const next = prev.filter((x) => x !== item);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const clearAllRecent = () => {
    setRecent([]);
    localStorage.removeItem(RECENT_KEY);
  };

  useEffect(() => {
    const trimmed = query.trim();
    let cancelled = false;

    if (!trimmed) {
      setSpotifyTracks([]);
      if (free) {
        setLoading(true);
        Promise.allSettled([
          searchITunesTracks('top hits 2025', 12),
          fetchTrendingAudius(8),
        ])
          .then(([itRes, auRes]) => {
            if (cancelled) return;
            setItunesTracks(itRes.status === 'fulfilled' ? itRes.value : []);
            setAudiusTracks(auRes.status === 'fulfilled' ? auRes.value : []);
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      } else {
        setItunesTracks([]);
        setAudiusTracks([]);
      }
      setError('');
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        if (free) {
          const [itRes, auRes] = await Promise.allSettled([
            searchITunesTracks(trimmed, 16),
            searchAudiusTracks(trimmed, 10),
          ]);
          if (cancelled) return;

          setItunesTracks(itRes.status === 'fulfilled' ? itRes.value : []);
          setAudiusTracks(auRes.status === 'fulfilled' ? auRes.value : []);

          if (itRes.status === 'rejected' && auRes.status === 'rejected') {
            throw itRes.reason;
          }
          saveRecent(trimmed);
        } else {
          const encoded = encodeURIComponent(trimmed);
          const res = await apiClient.get(`search?q=${encoded}&type=track&limit=20`);
          if (!cancelled) {
            setSpotifyTracks(res.data?.tracks?.items || []);
            saveRecent(trimmed);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const { status, detail } = extractSpotifyError(err);
          setError(`Search failed (${status || 'error'}): ${detail}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, free]);

  const handlePlayFromList = (list, idx) => {
    playTracks(list, idx, query ? `Search: ${query}` : 'Discover');
  };

  const renderCard = (track, idx, list) => {
    const liked = isLiked(track.id);
    const isAudius = track.source === 'audius';

    return (
      <div
        key={track.id}
        className="song-container"
        onClick={() => handlePlayFromList(list, idx)}
      >
        <div className="playlist-img-wrap">
          <img
            src={track?.album?.images?.[0]?.url || FALLBACK_COVER}
            alt={track?.name}
            className="playlist-img"
            onError={(e) => {
              e.currentTarget.src = FALLBACK_COVER;
            }}
          />
          <div className="playlist-play-fab">
            <FaPlay size={15} style={{ marginLeft: 2 }} />
          </div>
        </div>
        <div className="card-meta-row">
          <div style={{ minWidth: 0 }}>
            <p className="playlist-title">{track?.name}</p>
            <p className="playlist-subtitle">
              {(track?.artists || []).map((a) => a.name).join(', ')}
            </p>
          </div>
          <div className="card-btn-group">
            {free && <AddToPlaylistMenu track={track} />}
            <button
              type="button"
              className={`card-like-btn ${liked ? 'liked' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleLike(track);
              }}
              title={liked ? 'Unlike' : 'Like song'}
            >
              {liked ? <FaHeart size={13} /> : <FaRegHeart size={13} />}
            </button>
          </div>
        </div>
        <div className="card-footer">
          <span>
            {isAudius ? (
              <span className="source-pill-badge audius-pill">Full Song</span>
            ) : free ? (
              <span className="source-pill-badge preview-pill">30s Preview</span>
            ) : (
              track?.album?.release_date?.slice(0, 4) || track?.genre || ''
            )}
          </span>
          <span>
            {track?.full_duration_ms || track?.duration_ms
              ? formatTime((track.full_duration_ms || track.duration_ms) / 1000)
              : '—'}
          </span>
        </div>
      </div>
    );
  };

  const hasAnyResults = free
    ? audiusTracks.length > 0 || itunesTracks.length > 0
    : spotifyTracks.length > 0;

  return (
    <div className="screen-container">
      <div className="screen-header">
        <div>
          <h1 className="screen-title">Search</h1>
          <p className="screen-subtitle">
            {!free
              ? 'Search via Spotify Web API'
              : 'Unified search — Audius full songs & iTunes 30s previews'}
          </p>
        </div>
      </div>

      <div className="search-bar-wrap">
        <FaSearch className="search-icon" size={15} />
        <input
          className="search-input"
          type="text"
          autoComplete="off"
          value={query}
          placeholder="Search any song, artist, or album…"
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => setQuery('')}
            title="Clear search"
          >
            <FaTimes size={13} />
          </button>
        )}
      </div>

      {!query && (
        <div className="recent-row">
          {recent.length > 0 ? (
            <>
              {recent.map((item) => (
                <div key={item} className="recent-chip-wrap">
                  <button
                    type="button"
                    className="recent-chip-label"
                    onClick={() => setQuery(item)}
                  >
                    {item}
                  </button>
                  <button
                    type="button"
                    className="recent-chip-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeRecent(item);
                    }}
                    title={`Remove "${item}"`}
                    aria-label={`Remove ${item}`}
                  >
                    <FaTimes size={9} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="recent-clear-all"
                onClick={clearAllRecent}
              >
                Clear all
              </button>
            </>
          ) : (
            QUICK_MOODS.map((item) => (
              <button
                key={item}
                type="button"
                className="recent-chip"
                onClick={() => setQuery(item)}
              >
                {item}
              </button>
            ))
          )}
        </div>
      )}

      {error && (
        <div className="error-banner" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span>{error}</span>
          {!free && onSwitchToFree && (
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

      {loading ? (
        <div className="result-wrapper">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="song-container skeleton-card">
              <div className="skeleton skeleton-img" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </div>
          ))}
        </div>
      ) : !hasAnyResults ? (
        <div className="empty-state">
          <FaSearch size={30} />
          <p>{query ? `No tracks found for "${query}"` : 'Type a song or artist name'}</p>
        </div>
      ) : free ? (
        <>
          {itunesTracks.length > 0 && (
            <section className="lib-section">
              <div className="search-section-head">
                <h2 className="section-label" style={{ marginBottom: 0 }}>
                  {query ? 'iTunes' : 'Discover'}
                </h2>
                <span className="source-pill-badge preview-pill">30s PREVIEW</span>
              </div>
              <div className="result-wrapper">
                {itunesTracks.map((t, i) => renderCard(t, i, itunesTracks))}
              </div>
            </section>
          )}

          {audiusTracks.length > 0 && (
            <section className="lib-section">
              <div className="search-section-head">
                <h2 className="section-label" style={{ marginBottom: 0 }}>
                  {query ? 'Audius' : 'Trending Full Tracks'}
                </h2>
                <span className="source-pill-badge audius-pill">FULL SONGS · FREE</span>
              </div>
              <div className="result-wrapper">
                {audiusTracks.map((t, i) => renderCard(t, i, audiusTracks))}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="result-wrapper">
          {spotifyTracks.map((t, i) => renderCard(t, i, spotifyTracks))}
        </div>
      )}
    </div>
  );
};

export default Search;
