import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaPlay, FaMusic, FaPlus, FaChevronRight } from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, extractSpotifyError, formatTime, isDemoMode } from '../Spotify/Spotify';
import { fetchITunesAlbumTracks, searchITunesAlbums, searchITunesTracks } from '../services/itunesApi';
import { fetchTrendingAudius } from '../services/audiusApi';
import { getOrCreateUserName } from '../utils/funkyName';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import LocalFilesDrop from '../components/LocalFilesDrop';
import '../styles/globalStyles.css';
import '../styles/library.css';

const DISCOVER_CACHE_KEY = 'vs_home_discover_v3';
const DISCOVER_TTL_MS = 1000 * 60 * 15;

const MOOD_TILES = [
  {
    label: 'Late Night',
    itunesGenre: 'R&B/Soul',
    audiusGenre: 'R&B/Soul',
    bg: 'linear-gradient(135deg, #312e81, #0f172a)',
  },
  {
    label: 'Bollywood',
    itunesGenre: 'Bollywood',
    audiusQuery: 'Bollywood',
    bg: 'linear-gradient(135deg, #be123c, #4c0519)',
  },
  {
    label: 'Pop Hits',
    itunesGenre: 'Pop',
    audiusGenre: 'Pop',
    bg: 'linear-gradient(135deg, #0284c7, #1e3a8a)',
  },
  {
    label: 'Lo-Fi Chill',
    itunesGenre: 'Downtempo',
    audiusGenre: 'Lo-Fi',
    bg: 'linear-gradient(135deg, #0f766e, #134e4a)',
  },
  {
    label: 'Workout',
    itunesGenre: 'Dance',
    audiusGenre: 'Electronic',
    bg: 'linear-gradient(135deg, #ea580c, #7c2d12)',
  },
  {
    label: 'Hip-Hop',
    itunesGenre: 'Hip-Hop/Rap',
    audiusGenre: 'Hip-Hop/Rap',
    bg: 'linear-gradient(135deg, #7e22ce, #3b0764)',
  },
];

function readDiscoverCache() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DISCOVER_CACHE_KEY) || 'null');
    if (raw && Date.now() - raw.ts < DISCOVER_TTL_MS) return raw;
  } catch {}
  return null;
}

function trackFingerprint(t) {
  const title = String(t?.name || '')
    .toLowerCase()
    .replace(/\(\s*(feat\.?|ft\.?|from\b|explicit|clean|single|album|bonus|deluxe|original|motion picture)[^)]*\)/gi, ' ')
    .replace(/\[\s*(feat\.?|ft\.?|from\b|explicit|clean|single|album|bonus|deluxe)[^\]]*\]/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const primaryArtist = String(t?.artists?.[0]?.name || '')
    .toLowerCase()
    .split(/[,&]|feat\.?|ft\./i)[0]
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return title ? `${title}|${primaryArtist}` : '';
}

function dedupeTracks(list, limit) {
  const seenIds = new Set();
  const seenKeys = new Set();
  const out = [];
  for (const t of list || []) {
    if (!t?.id) continue;
    const key = trackFingerprint(t);
    if (seenIds.has(t.id) || (key && seenKeys.has(key))) continue;
    seenIds.add(t.id);
    if (key) seenKeys.add(key);
    out.push(t);
    if (limit && out.length >= limit) break;
  }
  return out;
}

function getGreeting() {
  const h = new Date().getHours();
  const base = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const savedName = getOrCreateUserName();
  return `${base}, ${savedName}`;
}

const TrackSlideCarousel = ({ tracks, queueLabel, onPlay, perSlide = 4 }) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const carouselRef = useRef(null);

  const slides = useMemo(() => {
    const chunks = [];
    for (let i = 0; i < tracks.length; i += perSlide) {
      chunks.push(tracks.slice(i, i + perSlide));
    }
    return chunks;
  }, [tracks, perSlide]);

  const handleScroll = () => {
    const el = carouselRef.current;
    if (!el || !slides.length) return;
    const step = el.clientWidth || 1;
    const idx = Math.max(0, Math.min(slides.length - 1, Math.round(el.scrollLeft / step)));
    if (idx !== activeSlide) setActiveSlide(idx);
  };

  const scrollToSlide = (idx) => {
    const el = carouselRef.current;
    if (!el) return;
    const step = el.clientWidth || 1;
    el.scrollTo({ left: idx * step, behavior: 'smooth' });
    setActiveSlide(idx);
  };

  if (!slides.length) return null;

  return (
    <>
      <div ref={carouselRef} className="qp-carousel" onScroll={handleScroll}>
        {slides.map((slide, sIdx) => (
          <div key={sIdx} className="qp-slide">
            {slide.map((t, rIdx) => {
              const globalIdx = sIdx * perSlide + rIdx;
              const durSec = (t.full_duration_ms || t.duration_ms || 0) / 1000;
              return (
                <div
                  key={t.id || globalIdx}
                  className="qp-row"
                  onClick={() => onPlay(tracks, globalIdx, queueLabel)}
                >
                  <div className="qp-thumb-wrap">
                    <img
                      src={t.album?.images?.[0]?.url || FALLBACK_COVER}
                      alt={t.name}
                      className="qp-thumb"
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_COVER;
                      }}
                    />
                    <span className="qp-thumb-play" aria-hidden="true">
                      <FaPlay size={12} style={{ marginLeft: 2 }} />
                    </span>
                  </div>
                  <div className="qp-meta">
                    <p className="qp-title">{t.name}</p>
                    <p className="qp-artist">
                      {(t.artists || []).map((a) => a.name).join(', ')}
                    </p>
                  </div>
                  {durSec > 0 && (
                    <span className="qp-duration">{formatTime(durSec)}</span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="qp-dots" role="tablist" aria-label={`${queueLabel} slides`}>
          {slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              className={`qp-dot ${activeSlide === idx ? 'active' : ''}`}
              onClick={() => scrollToSlide(idx)}
              aria-label={`Slide ${idx + 1}`}
              aria-selected={activeSlide === idx}
            />
          ))}
        </div>
      )}
    </>
  );
};

const Library = ({ onSwitchToFree }) => {
  const navigate = useNavigate();
  const { playTracks } = usePlayer();
  const {
    playlists: localPlaylists,
    recentTracks: localRecent,
    seeding,
    createPlaylist,
    upsertLocalPlaylist,
  } = useLocalLibrary();

  const [spotifyPlaylists, setSpotifyPlaylists] = useState([]);
  const [spotifyRecent, setSpotifyRecent] = useState([]);
  const [loading, setLoading] = useState(!isDemoMode());
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [trendingSongs, setTrendingSongs] = useState([]);
  const [topAlbums, setTopAlbums] = useState([]);
  const [trendingFull, setTrendingFull] = useState([]);

  const free = isDemoMode();

  // Populate rich home discovery shelves (Trending Songs, Top Albums, Audius Full Tracks)
  useEffect(() => {
    if (!free) return;
    const cached = readDiscoverCache();
    if (cached) {
      setTrendingSongs(cached.songs || []);
      setTopAlbums(cached.albums || []);
      setTrendingFull(cached.audius || []);
      return;
    }

    let cancelled = false;
    Promise.allSettled([
      searchITunesTracks('trending hits 2025', 25),
      searchITunesAlbums('Arijit Singh The Weeknd', 10),
      fetchTrendingAudius(10),
    ]).then(([sRes, aRes, auRes]) => {
      if (cancelled) return;
      const songs = dedupeTracks(sRes.status === 'fulfilled' ? sRes.value : [], 15);
      const albums = aRes.status === 'fulfilled' ? aRes.value : [];
      const audius = dedupeTracks(auRes.status === 'fulfilled' ? auRes.value : [], 10);
      setTrendingSongs(songs);
      setTopAlbums(albums);
      setTrendingFull(audius);
      try {
        sessionStorage.setItem(
          DISCOVER_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), songs, albums, audius })
        );
      } catch {}
    });

    return () => {
      cancelled = true;
    };
  }, [free]);

  const handlePlayAlbum = async (e, album) => {
    e.stopPropagation();
    try {
      const res = await fetchITunesAlbumTracks(album.id);
      if (res.tracks?.length) {
        playTracks(res.tracks, 0, album.name);
      } else {
        navigate(`/album/${album.id}`);
      }
    } catch {
      navigate(`/album/${album.id}`);
    }
  };

  useEffect(() => {
    if (free) {
      setLoading(false);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.allSettled([
      apiClient.get('me/playlists?limit=50'),
      apiClient.get('me/player/recently-played?limit=6'),
    ]).then(([plRes, recRes]) => {
      if (cancelled) return;
      if (plRes.status === 'fulfilled') {
        setSpotifyPlaylists(plRes.value.data?.items || []);
      } else {
        const { status, detail } = extractSpotifyError(plRes.reason);
        setError(`Spotify API (${status || 'error'}): ${detail}`);
      }
      if (recRes.status === 'fulfilled') {
        const items = recRes.value.data?.items || [];
        const unique = [];
        const seen = new Set();
        for (const it of items) {
          const id = it?.track?.id;
          if (id && !seen.has(id)) {
            seen.add(id);
            unique.push(it.track);
          }
        }
        setSpotifyRecent(unique.slice(0, 6));
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [free]);

  const playlists = free ? localPlaylists : spotifyPlaylists;
  const recentTracks = useMemo(
    () => dedupeTracks(free ? localRecent : spotifyRecent),
    [free, localRecent, spotifyRecent]
  );

  // Build YouTube Music-style Quick Picks (up to 12 distinct tracks -> 3 slides × 4 compact rows)
  const quickPickTracks = useMemo(
    () => dedupeTracks([...recentTracks, ...trendingSongs], 12),
    [recentTracks, trendingSongs]
  );

  const openPlaylist = (pl) => {
    navigate(`/playlist/${pl.id}`);
  };

  const handlePlayPlaylist = async (e, pl) => {
    e.stopPropagation();
    if (free) {
      if (pl.tracks?.length) {
        playTracks(pl.tracks, 0, pl.name);
      } else {
        openPlaylist(pl);
      }
      return;
    }
    try {
      const res = await apiClient.get(`playlists/${pl.id}/tracks?limit=50`);
      const items = (res.data?.items || []).map((it) => it.track).filter(Boolean);
      if (items.length) {
        playTracks(items, 0, pl.name);
      } else {
        openPlaylist(pl);
      }
    } catch {
      openPlaylist(pl);
    }
  };

  const playQuickTrack = (list, idx, title) => {
    playTracks(list, idx, title);
  };

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    createPlaylist(newPlaylistName);
    setNewPlaylistName('');
    setShowCreate(false);
  };

  return (
    <div className="screen-container">
      <div className="screen-header">
        <div>
          <h1 className="screen-title">{getGreeting()}</h1>
          <p className="screen-subtitle">
            {free
              ? `Free Mode · ${playlists.length} playlists · Local MP3s & Music Search`
              : `${playlists.length} saved playlist${playlists.length === 1 ? '' : 's'} from Spotify`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <LocalFilesDrop
            onTracksLoaded={(tracks, label, kind) => {
              const targetId = upsertLocalPlaylist({ tracks, label, kind });
              if (targetId) {
                navigate(`/playlist/${targetId}`);
              }
            }}
          />
          {free && (
            <button
              type="button"
              className="fav-play-all"
              onClick={() => setShowCreate((s) => !s)}
            >
              <FaPlus size={12} /> New Playlist
            </button>
          )}
        </div>
      </div>

      {showCreate && free && (
        <form className="create-pl-bar" onSubmit={handleCreate}>
          <input
            type="text"
            className="search-input"
            placeholder="Name your new playlist (e.g. Gym Hits, Roadtrip)…"
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="fav-play-all">Create</button>
        </form>
      )}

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
              Switch to Free Mode (Real Previews)
            </button>
          )}
        </div>
      )}

      {free && quickPickTracks.length > 0 && (
        <section className="lib-section">
          <div className="shelf-head">
            <h2 className="section-label" style={{ marginBottom: 0 }}>Quick Picks</h2>
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => playQuickTrack(quickPickTracks, 0, 'Quick Picks')}
            >
              Play all <FaPlay size={9} style={{ marginLeft: 2 }} />
            </button>
          </div>
          <TrackSlideCarousel
            tracks={quickPickTracks}
            queueLabel="Quick Picks"
            onPlay={playQuickTrack}
          />
        </section>
      )}

      <section className="lib-section">
        <h2 className="section-label">Your Playlists</h2>
        {loading || (free && seeding && playlists.length === 0) ? (
          <div className="library-body">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="playlist-card skeleton-card">
                <div className="skeleton skeleton-img" />
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line short" />
              </div>
            ))}
          </div>
        ) : playlists.length === 0 ? (
          <div className="empty-state">
            <FaMusic size={34} />
            <p>No playlists yet</p>
            <span>
              {free
                ? 'Hit "+ New Playlist" above or add songs from Search!'
                : 'Switch to Free Mode to play real music without Spotify Premium.'}
            </span>
          </div>
        ) : (
          <div className="library-body">
            {playlists.map((playlist) => {
              const count = free
                ? playlist.tracks?.length ?? 0
                : playlist.tracks?.total ?? 0;
              return (
                <div
                  key={playlist.id}
                  className="playlist-card"
                  onClick={() => openPlaylist(playlist)}
                >
                  <div className="playlist-img-wrap">
                    <img
                      src={playlist.images?.[0]?.url || FALLBACK_COVER}
                      alt={playlist.name}
                      className="playlist-img"
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_COVER;
                      }}
                    />
                    <button
                      type="button"
                      className="playlist-play-fab"
                      onClick={(e) => handlePlayPlaylist(e, playlist)}
                      title={`Play ${playlist.name}`}
                      aria-label={`Play ${playlist.name}`}
                    >
                      <FaPlay size={15} style={{ marginLeft: 2 }} />
                    </button>
                  </div>
                  <p className="playlist-title">{playlist.name}</p>
                  <p className="playlist-subtitle">
                    {count} song{count === 1 ? '' : 's'}
                    {free && playlist.isLocal
                      ? ' · Local'
                      : free && playlist.isCustom
                      ? ' · Custom'
                      : ''}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {recentTracks.length > 0 && (
        <section className="lib-section">
          <div className="shelf-head">
            <h2 className="section-label" style={{ marginBottom: 0 }}>Jump Back In</h2>
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => playQuickTrack(recentTracks, 0, 'Recently Played')}
            >
              Play all <FaPlay size={9} style={{ marginLeft: 2 }} />
            </button>
          </div>
          <TrackSlideCarousel
            tracks={recentTracks}
            queueLabel="Recently Played"
            onPlay={playQuickTrack}
          />
        </section>
      )}

      {free && trendingSongs.length > 0 && (
        <section className="lib-section">
          <div className="shelf-head">
            <h2 className="section-label" style={{ marginBottom: 0 }}>Trending Right Now</h2>
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => navigate('/search', { state: { q: 'trending hits 2025' } })}
            >
              See all <FaChevronRight size={10} />
            </button>
          </div>
          <div className="horizontal-shelf">
            {trendingSongs.map((t, i) => (
              <div
                key={t.id}
                className="shelf-card"
                onClick={() => playQuickTrack(trendingSongs, i, 'Trending Right Now')}
              >
                <div className="playlist-img-wrap">
                  <img
                    src={t.album?.images?.[0]?.url || FALLBACK_COVER}
                    alt={t.name}
                    className="playlist-img"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_COVER;
                    }}
                  />
                  <div className="playlist-play-fab">
                    <FaPlay size={14} style={{ marginLeft: 2 }} />
                  </div>
                </div>
                <p className="playlist-title">{t.name}</p>
                <p className="playlist-subtitle">
                  {(t.artists || []).map((a) => a.name).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {free && topAlbums.length > 0 && (
        <section className="lib-section">
          <div className="shelf-head">
            <h2 className="section-label" style={{ marginBottom: 0 }}>Top Albums</h2>
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => navigate('/search', { state: { q: 'Arijit Singh' } })}
            >
              Explore <FaChevronRight size={10} />
            </button>
          </div>
          <div className="horizontal-shelf">
            {topAlbums.map((album) => (
              <div
                key={album.id}
                className="shelf-card"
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
                    <FaPlay size={14} style={{ marginLeft: 2 }} />
                  </button>
                </div>
                <p className="playlist-title">{album.name}</p>
                <p className="playlist-subtitle">
                  {album.artist}
                  {album.release_date ? ` · ${album.release_date.slice(0, 4)}` : ''}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {free && trendingFull.length > 0 && (
        <section className="lib-section">
          <div className="shelf-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 className="section-label" style={{ marginBottom: 0 }}>Full Tracks</h2>
              <span className="source-pill-badge audius-pill">AUDIUS · FREE</span>
            </div>
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => navigate('/search')}
            >
              Browse <FaChevronRight size={10} />
            </button>
          </div>
          <div className="horizontal-shelf">
            {trendingFull.map((t, i) => (
              <div
                key={t.id}
                className="shelf-card"
                onClick={() => playQuickTrack(trendingFull, i, 'Audius Full Tracks')}
              >
                <div className="playlist-img-wrap">
                  <img
                    src={t.album?.images?.[0]?.url || FALLBACK_COVER}
                    alt={t.name}
                    className="playlist-img"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_COVER;
                    }}
                  />
                  <div className="playlist-play-fab">
                    <FaPlay size={14} style={{ marginLeft: 2 }} />
                  </div>
                </div>
                <p className="playlist-title">{t.name}</p>
                <p className="playlist-subtitle">
                  {(t.artists || []).map((a) => a.name).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {free && (
        <section className="lib-section">
          <h2 className="section-label">Browse by Mood</h2>
          <div className="mood-grid">
            {MOOD_TILES.map((mood) => (
              <button
                key={mood.label}
                type="button"
                className="mood-tile"
                style={{ background: mood.bg }}
                onClick={() => navigate('/search', { state: { mood } })}
              >
                <span className="mood-tile-title">{mood.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default Library;
