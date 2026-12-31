import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FaSearch, FaPlay, FaTimes, FaHeart, FaRegHeart, FaYoutube } from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, extractSpotifyError, formatTime, isDemoMode } from '../Spotify/Spotify';
import {
  fetchITunesAlbumTracks,
  searchITunesAlbums,
  searchITunesAlbumsByGenre,
  searchITunesByGenre,
  searchITunesTracks,
} from '../services/itunesApi';
import { fetchTrendingAudius, searchAudiusTracks } from '../services/audiusApi';
import { hasYouTubeKey, searchYouTubeCandidates } from '../services/youtubeApi';
import { dedupeTracks, hasCatalogTitleMatch } from '../services/songMatcher';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import AddToPlaylistMenu from '../components/AddToPlaylistMenu';
import '../styles/globalStyles.css';
import '../styles/search.css';

const RECENT_KEY = 'vs_recent_searches';
const QUICK_MOODS = ['Arijit Singh', 'The Weeknd', 'Daft Punk', 'Lo-fi Chill', 'Travis Scott', 'Electronic'];

const Search = ({ onSwitchToFree }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef(null);
  const { playTracks, isLiked, toggleLike, openYouTubeFull } = usePlayer();
  const { playlists: localPlaylists } = useLocalLibrary();
  const free = isDemoMode();

  const [query, setQuery] = useState(() => location.state?.q || '');
  const [activeMood, setActiveMood] = useState(() => location.state?.mood || null);

  useEffect(() => {
    if (location.state?.mood) {
      setActiveMood(location.state.mood);
      setQuery('');
    } else if (location.state?.q) {
      setActiveMood(null);
      setQuery(location.state.q);
    }
  }, [location.state?.q, location.state?.mood]);
  const [audiusTracks, setAudiusTracks] = useState([]);
  const [itunesTracks, setItunesTracks] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [spotifyTracks, setSpotifyTracks] = useState([]);
  const [ytResults, setYtResults] = useState([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState('');
  const [ytSearchedFor, setYtSearchedFor] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'songs' | 'albums' | 'audius' | 'youtube'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState({ songs: false, albums: false, audius: false });
  const [loadingMore, setLoadingMore] = useState({ songs: false, albums: false, audius: false });
  const [fetchedMore, setFetchedMore] = useState({ songs: false, albums: false, audius: false });

  // Instant offline search across all uploaded local MP3/M4A/FLAC songs stored in IndexedDB
  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set();
    const hits = [];
    for (const pl of localPlaylists || []) {
      for (const t of pl.tracks || []) {
        if (t?.source !== 'local' || !t.id || seen.has(t.id)) continue;
        const hay = `${t.name || ''} ${(t.artists || []).map((a) => a.name).join(' ')} ${t.album?.name || ''}`.toLowerCase();
        if (hay.includes(q)) {
          seen.add(t.id);
          hits.push(t);
        }
      }
    }
    return hits;
  }, [query, localPlaylists]);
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

  const runYouTubeSearch = async (rawQuery) => {
    const q = String(rawQuery ?? query).trim();
    if (!q || !hasYouTubeKey()) return;
    setYtLoading(true);
    setYtError('');
    setYtSearchedFor(q);
    try {
      const items = await searchYouTubeCandidates(q, { maxResults: 15 });
      setYtResults(items);
    } catch (err) {
      setYtResults([]);
      setYtError(err?.message || 'Could not search YouTube right now.');
    } finally {
      setYtLoading(false);
    }
  };

  useEffect(() => {
    const trimmed = query.trim();
    let cancelled = false;
    setExpanded({ songs: false, albums: false, audius: false });
    setFetchedMore({ songs: false, albums: false, audius: false });
    setYtResults([]);
    setYtError('');
    setYtSearchedFor('');
    setActiveTab('all');

    if (!trimmed) {
      setSpotifyTracks([]);
      if (free && activeMood) {
        setLoading(true);
        setError('');
        const itGenre = activeMood.itunesGenre || activeMood.label;
        const auCall = activeMood.audiusGenre
          ? fetchTrendingAudius(10, activeMood.audiusGenre)
          : searchAudiusTracks(activeMood.audiusQuery || activeMood.label, 10);

        Promise.allSettled([
          searchITunesByGenre(itGenre, 18),
          searchITunesAlbumsByGenre(itGenre, 10),
          auCall,
        ])
          .then(([itRes, alRes, auRes]) => {
            if (cancelled) return;
            setItunesTracks(dedupeTracks(itRes.status === 'fulfilled' ? itRes.value : []));
            setAlbums(alRes.status === 'fulfilled' ? alRes.value : []);
            setAudiusTracks(dedupeTracks(auRes.status === 'fulfilled' ? auRes.value : []));
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
        return () => {
          cancelled = true;
        };
      }

      setAlbums([]);
      if (free) {
        setLoading(true);
        Promise.allSettled([
          searchITunesTracks('top hits 2025', 12),
          fetchTrendingAudius(8),
        ])
          .then(([itRes, auRes]) => {
            if (cancelled) return;
            setItunesTracks(dedupeTracks(itRes.status === 'fulfilled' ? itRes.value : []));
            setAudiusTracks(dedupeTracks(auRes.status === 'fulfilled' ? auRes.value : []));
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
          const [itRes, alRes, auRes] = await Promise.allSettled([
            searchITunesTracks(trimmed, 16),
            searchITunesAlbums(trimmed, 10),
            searchAudiusTracks(trimmed, 10),
          ]);
          if (cancelled) return;

          const nextItunes = dedupeTracks(itRes.status === 'fulfilled' ? itRes.value : []);
          const nextAlbums = alRes.status === 'fulfilled' ? alRes.value : [];
          const nextAudius = dedupeTracks(auRes.status === 'fulfilled' ? auRes.value : []);
          setItunesTracks(nextItunes);
          setAlbums(nextAlbums);
          setAudiusTracks(nextAudius);
          // Auto-search YouTube when catalog has ZERO results OR none of them genuinely match the title (e.g. "hood talk" vs "HOOD 06")
          const matchedCatalog = hasCatalogTitleMatch(trimmed, [...nextItunes, ...nextAudius]);
          if (!matchedCatalog && hasYouTubeKey()) {
            runYouTubeSearch(trimmed);
          }

          if (itRes.status === 'rejected' && alRes.status === 'rejected' && auRes.status === 'rejected') {
            throw itRes.reason;
          }
          saveRecent(trimmed);
        } else {
          const encoded = encodeURIComponent(trimmed);
          const res = await apiClient.get(`search?q=${encoded}&type=track,album&limit=16`);
          if (!cancelled) {
            setSpotifyTracks(res.data?.tracks?.items || []);
            const spAlbums = (res.data?.albums?.items || []).map((a) => ({
              id: a.id,
              name: a.name,
              artist: (a.artists || []).map((x) => x.name).join(', '),
              image: a.images?.[0]?.url || '',
              release_date: a.release_date || '',
              trackCount: a.total_tracks || 0,
              source: 'spotify',
            }));
            setAlbums(spAlbums);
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
  }, [query, free, activeMood]);

  const handlePlayFromList = (list, idx) => {
    playTracks(list, idx, query ? `Search: ${query}` : 'Discover');
  };

  const handleToggleShowAll = async (section) => {
    if (expanded[section]) {
      setExpanded((prev) => ({ ...prev, [section]: false }));
      return;
    }

    setExpanded((prev) => ({ ...prev, [section]: true }));
    if (fetchedMore[section] || !free) return;

    const trimmed = query.trim();
    setLoadingMore((prev) => ({ ...prev, [section]: true }));
    try {
      if (section === 'songs') {
        const more = activeMood && !trimmed
          ? await searchITunesByGenre(activeMood.itunesGenre || activeMood.label, 50)
          : await searchITunesTracks(trimmed || 'top hits 2025', 50);
        if (more.length) setItunesTracks(more);
      } else if (section === 'albums') {
        const more = activeMood && !trimmed
          ? await searchITunesAlbumsByGenre(activeMood.itunesGenre || activeMood.label, 36)
          : await searchITunesAlbums(trimmed, 36);
        if (more.length) setAlbums(more);
      } else if (section === 'audius') {
        const more = activeMood && !trimmed
          ? activeMood.audiusGenre
            ? await fetchTrendingAudius(30, activeMood.audiusGenre)
            : await searchAudiusTracks(activeMood.audiusQuery || activeMood.label, 30)
          : trimmed
            ? await searchAudiusTracks(trimmed, 30)
            : await fetchTrendingAudius(30);
        if (more.length) setAudiusTracks(more);
      }
      setFetchedMore((prev) => ({ ...prev, [section]: true }));
    } catch {
      // Keep already-loaded results cleanly if load-more fails
    } finally {
      setLoadingMore((prev) => ({ ...prev, [section]: false }));
    }
  };

  const handlePlayAlbum = async (e, album) => {
    e.stopPropagation();
    try {
      if (free) {
        const res = await fetchITunesAlbumTracks(album.id);
        if (res.tracks?.length) {
          playTracks(res.tracks, 0, album.name);
        } else {
          navigate(`/album/${album.id}`);
        }
      } else {
        const res = await apiClient.get(`albums/${album.id}`);
        const a = res.data;
        const items = (a.tracks?.items || []).map((t) => ({
          ...t,
          album: {
            id: a.id,
            name: a.name,
            release_date: a.release_date || '',
            images: a.images || [],
          },
          source: 'spotify',
        }));
        if (items.length) {
          playTracks(items, 0, a.name);
        } else {
          navigate(`/album/${album.id}`);
        }
      }
    } catch {
      navigate(`/album/${album.id}`);
    }
  };

  const renderAlbumCard = (album) => (
    <div
      key={`al_${album.id}`}
      className="song-container"
      onClick={() => navigate(`/album/${album.id}`)}
    >
      <div className="playlist-img-wrap">
        <img
          src={album.image || FALLBACK_COVER}
          alt={album.name}
          className="playlist-img"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_COVER;
          }}
        />
        <button
          type="button"
          className="playlist-play-fab"
          onClick={(e) => handlePlayAlbum(e, album)}
          title={`Play ${album.name}`}
          aria-label={`Play ${album.name}`}
        >
          <FaPlay size={15} style={{ marginLeft: 2 }} />
        </button>
      </div>
      <div className="card-meta-row">
        <div style={{ minWidth: 0 }}>
          <p className="playlist-title">{album.name}</p>
          <p className="playlist-subtitle">{album.artist}</p>
        </div>
      </div>
      <div className="card-footer">
        <span className="source-pill-badge album-pill">Album</span>
        <span>
          {[
            album.release_date?.slice(0, 4),
            album.trackCount ? `${album.trackCount} ${album.trackCount === 1 ? 'song' : 'songs'}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || '—'}
        </span>
      </div>
    </div>
  );

  const renderCard = (track, idx, list) => {
    const liked = isLiked(track.id);
    const isAudius = track.source === 'audius';
    const isLocal = track.source === 'local';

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
            {isLocal ? (
              <span className="source-pill-badge local-pill">Local Full</span>
            ) : isAudius ? (
              <span className="source-pill-badge audius-pill">Full Song</span>
            ) : free ? (
              <span className="source-pill-badge preview-pill">
                {hasYouTubeKey() ? 'Full Auto' : '30s Preview'}
              </span>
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
    ? localMatches.length > 0 || audiusTracks.length > 0 || itunesTracks.length > 0 || albums.length > 0 || ytResults.length > 0 || ytLoading
    : spotifyTracks.length > 0 || albums.length > 0;

  return (
    <div className="screen-container">
      <div className="screen-header">
        <div>
          <h1 className="screen-title">Search</h1>
          <p className="screen-subtitle">
            {!free
              ? 'Search songs & albums via Spotify Web API'
              : 'Search songs, albums & artists — iTunes & Audius'}
          </p>
        </div>
      </div>

      <form
        className="search-bar-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          inputRef.current?.blur();
          if (free && query.trim().length >= 2 && hasYouTubeKey()) {
            runYouTubeSearch(query);
          }
        }}
      >
        <FaSearch className="search-icon" size={15} />
        <input
          ref={inputRef}
          className="search-input"
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          placeholder="Search any song, artist, or album…"
          onChange={(e) => {
            if (activeMood) setActiveMood(null);
            setQuery(e.target.value);
          }}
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
      </form>

      {activeMood && !query && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className="source-pill-badge"
            style={{
              background: activeMood.bg,
              color: '#ffffff',
              padding: '6px 12px',
              fontSize: '0.78rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              border: '1px solid rgba(255,255,255,0.18)',
            }}
          >
            Genre: {activeMood.label}
            <button
              type="button"
              onClick={() => setActiveMood(null)}
              aria-label="Clear genre"
              style={{
                border: 'none',
                background: 'rgba(0,0,0,0.3)',
                color: '#fff',
                width: 18,
                height: 18,
                borderRadius: '50%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <FaTimes size={9} />
            </button>
          </span>
        </div>
      )}

      {!query && !activeMood && (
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
          {free && query.trim().length >= 2 && hasYouTubeKey() && (
            <button
              type="button"
              className="yt-search-btn"
              onClick={() => runYouTubeSearch(query)}
              disabled={ytLoading}
            >
              <FaYoutube size={14} /> {ytLoading ? 'Searching YouTube…' : 'Search YouTube'}
            </button>
          )}
        </div>
      ) : free ? (
        <>
          {query.trim().length >= 2 && (
            <div className="search-filter-tabs" role="tablist" aria-label="Filter results">
              {[
                { key: 'all', label: 'All' },
                ...(hasYouTubeKey() ? [{ key: 'youtube', label: 'YouTube' }] : []),
                { key: 'songs', label: 'Songs' },
                { key: 'albums', label: 'Albums' },
                { key: 'audius', label: 'Audius' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  className={`search-filter-tab ${activeTab === tab.key ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab(tab.key);
                    if (tab.key === 'youtube' && ytSearchedFor !== query.trim() && !ytLoading) {
                      runYouTubeSearch(query);
                    }
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'youtube') && query.trim().length >= 2 && hasYouTubeKey() && (ytResults.length > 0 || ytLoading || ytError || ytSearchedFor !== query.trim()) && (
            <section className="lib-section">
              <div className="search-section-head">
                <div className="search-section-title-group">
                  <h2 className="section-label" style={{ marginBottom: 0 }}>YouTube</h2>
                  <span className="source-pill-badge yt-pill">FULL · VIDEO</span>
                </div>
                {ytSearchedFor !== query.trim() && !ytLoading && (
                  <button
                    type="button"
                    className="yt-search-btn"
                    onClick={() => runYouTubeSearch(query)}
                  >
                    <FaYoutube size={13} /> Search YouTube
                  </button>
                )}
              </div>
              {ytLoading ? (
                <div className="result-wrapper">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="song-container skeleton-card">
                      <div className="skeleton skeleton-img" />
                      <div className="skeleton skeleton-line" />
                      <div className="skeleton skeleton-line short" />
                    </div>
                  ))}
                </div>
              ) : ytError ? (
                <p style={{ fontSize: '0.8rem', color: '#fda4af' }}>{ytError}</p>
              ) : ytResults.length > 0 ? (
                <div className="result-wrapper">
                  {ytResults.slice(0, activeTab === 'youtube' ? 10 : 8).map((item, idx) => (
                    <div
                      key={item.videoId}
                      className="song-container"
                      onClick={() =>
                        openYouTubeFull(
                          {
                            id: `yt_${item.videoId}`,
                            videoId: item.videoId,
                            name: item.title,
                            artists: [{ name: item.channelTitle || 'YouTube' }],
                            album: { name: 'YouTube', images: [{ url: item.thumbnail || FALLBACK_COVER }] },
                            duration_ms: item.durationSec ? item.durationSec * 1000 : 180000,
                            full_duration_ms: item.durationSec ? item.durationSec * 1000 : 180000,
                            source: 'youtube',
                          },
                          { candidates: ytResults, initialIndex: idx }
                        )
                      }
                    >
                      <div className="playlist-img-wrap">
                        <img
                          src={item.thumbnail || FALLBACK_COVER}
                          alt={item.title}
                          className="playlist-img"
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_COVER;
                          }}
                        />
                        <div className="playlist-play-fab">
                          <FaPlay size={15} style={{ marginLeft: 2 }} />
                        </div>
                      </div>
                      <p className="playlist-title">{item.title}</p>
                      <p className="playlist-subtitle">{item.channelTitle}</p>
                      <div className="card-footer">
                        <span className="source-pill-badge yt-pill">Full Video</span>
                        <span>{item.durationSec > 0 ? formatTime(item.durationSec) : <FaYoutube size={13} color="#ff6b6b" />}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          )}

          {activeTab === 'all' && localMatches.length > 0 && (
            <section className="lib-section">
              <div className="search-section-head">
                <div className="search-section-title-group">
                  <h2 className="section-label" style={{ marginBottom: 0 }}>Your Local Library</h2>
                  <span className="source-pill-badge local-pill">FULL · OFFLINE</span>
                </div>
              </div>
              <div className="result-wrapper">
                {localMatches.map((t, i) => renderCard(t, i, localMatches))}
              </div>
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'songs') && itunesTracks.length > 0 && (() => {
            const visibleSongs = activeTab === 'songs' || expanded.songs ? itunesTracks : itunesTracks.slice(0, 8);
            return (
              <section className="lib-section">
                <div className="search-section-head">
                  <div className="search-section-title-group">
                    <h2 className="section-label" style={{ marginBottom: 0 }}>
                      {query ? 'Songs' : 'Discover'}
                    </h2>
                    {!hasYouTubeKey() && (
                      <span className="source-pill-badge preview-pill">30s PREVIEW</span>
                    )}
                  </div>
                  {(itunesTracks.length > 8 || query || activeMood) && activeTab === 'all' && (
                    <button
                      type="button"
                      className={`show-all-btn ${loadingMore.songs ? 'is-loading' : ''}`}
                      onClick={() => handleToggleShowAll('songs')}
                      disabled={loadingMore.songs}
                      aria-label={loadingMore.songs ? 'Loading more songs' : expanded.songs ? 'Show less' : 'Show all'}
                    >
                      {loadingMore.songs ? <span className="show-all-spinner" /> : expanded.songs ? 'Show less' : 'Show all'}
                    </button>
                  )}
                </div>
                <div className="result-wrapper">
                  {visibleSongs.map((t, i) => renderCard(t, i, itunesTracks))}
                </div>
              </section>
            );
          })()}

          {(activeTab === 'all' || activeTab === 'albums') && albums.length > 0 && (() => {
            const visibleAlbums = activeTab === 'albums' || expanded.albums ? albums : albums.slice(0, 6);
            return (
              <section className="lib-section">
                <div className="search-section-head">
                  <div className="search-section-title-group">
                    <h2 className="section-label" style={{ marginBottom: 0 }}>Albums</h2>
                    <span className="source-pill-badge album-pill">FULL TRACKLIST</span>
                  </div>
                  {(albums.length > 6 || query || activeMood) && activeTab === 'all' && (
                    <button
                      type="button"
                      className={`show-all-btn ${loadingMore.albums ? 'is-loading' : ''}`}
                      onClick={() => handleToggleShowAll('albums')}
                      disabled={loadingMore.albums}
                      aria-label={loadingMore.albums ? 'Loading more albums' : expanded.albums ? 'Show less' : 'Show all'}
                    >
                      {loadingMore.albums ? <span className="show-all-spinner" /> : expanded.albums ? 'Show less' : 'Show all'}
                    </button>
                  )}
                </div>
                <div className="result-wrapper">
                  {visibleAlbums.map(renderAlbumCard)}
                </div>
              </section>
            );
          })()}

          {(activeTab === 'all' || activeTab === 'audius') && audiusTracks.length > 0 && (() => {
            const visibleAudius = activeTab === 'audius' || expanded.audius ? audiusTracks : audiusTracks.slice(0, 6);
            return (
              <section className="lib-section">
                <div className="search-section-head">
                  <div className="search-section-title-group">
                    <h2 className="section-label" style={{ marginBottom: 0 }}>
                      {query ? 'Audius' : 'Trending Full'}
                    </h2>
                    <span className="source-pill-badge audius-pill">FULL · FREE</span>
                  </div>
                  {(audiusTracks.length > 6 || query || activeMood) && activeTab === 'all' && (
                    <button
                      type="button"
                      className={`show-all-btn ${loadingMore.audius ? 'is-loading' : ''}`}
                      onClick={() => handleToggleShowAll('audius')}
                      disabled={loadingMore.audius}
                      aria-label={loadingMore.audius ? 'Loading more tracks' : expanded.audius ? 'Show less' : 'Show all'}
                    >
                      {loadingMore.audius ? <span className="show-all-spinner" /> : expanded.audius ? 'Show less' : 'Show all'}
                    </button>
                  )}
                </div>
                <div className="result-wrapper">
                  {visibleAudius.map((t, i) => renderCard(t, i, audiusTracks))}
                </div>
              </section>
            );
          })()}

        </>
      ) : (
        <>
          {spotifyTracks.length > 0 && (
            <section className="lib-section">
              <div className="search-section-head">
                <h2 className="section-label" style={{ marginBottom: 0 }}>Songs</h2>
              </div>
              <div className="result-wrapper">
                {spotifyTracks.map((t, i) => renderCard(t, i, spotifyTracks))}
              </div>
            </section>
          )}
          {albums.length > 0 && (
            <section className="lib-section">
              <div className="search-section-head">
                <h2 className="section-label" style={{ marginBottom: 0 }}>Albums</h2>
              </div>
              <div className="result-wrapper">
                {albums.map(renderAlbumCard)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default Search;
