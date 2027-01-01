import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaPlay, FaMusic, FaPlus, FaChevronRight, FaLink } from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, extractSpotifyError, formatTime, isDemoMode } from '../Spotify/Spotify';
import { fetchITunesAlbumTracks, searchITunesAlbums, searchITunesTracks } from '../services/itunesApi';
import { fetchTrendingAudius } from '../services/audiusApi';
import {
  fetchYouTubeHomeShelves,
  fetchYouTubePlaylistTracks,
  hasYouTubeKey,
} from '../services/youtubeApi';
import { dedupeTracks } from '../services/songMatcher';
import { getOrCreateUserName } from '../utils/funkyName';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import LocalFilesDrop from '../components/LocalFilesDrop';
import '../styles/globalStyles.css';
import '../styles/library.css';

const DISCOVER_CACHE_KEY = 'vs_home_discover_v3';
const REGIONAL_CACHE_KEY = 'vs_home_regional_v1';
const DISCOVER_TTL_MS = 1000 * 60 * 15;
const REGIONAL_TTL_MS = 1000 * 60 * 30;

const HOME_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'dhh', label: 'DHH' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'punjabi', label: 'Punjabi' },
  { id: 'english', label: 'English', query: 'latest english pop hits official music video', title: 'Global Hits' },
  { id: 'telugu', label: 'Telugu', query: 'latest telugu songs official lyrical video', title: 'Telugu Hits' },
  { id: 'pop', label: 'Pop', query: 'latest pop hits official music video', title: 'Pop Hits' },
];

const LABEL_CHANNEL_RE =
  /\b(t-?series|zee music|sony music|saregama|yrf|yash raj|tips official|divo|speed records|white hill|desi melodies|geet mp3|mass appeal|def jam|kalamkaar|brown town|universal music|warner music|atlantic|republic|columbia|interscope|jatt|music company|records|entertainment|films|studios|originals|tv|channel|official)\b/i;

const KNOWN_NORTH_ARTISTS = [
  'KR$NA',
  'Seedhe Maut',
  'Divine',
  'Raftaar',
  'MC Stan',
  'Karan Aujla',
  'Diljit Dosanjh',
  'AP Dhillon',
  'Cheema Y',
  'Gur Sidhu',
  'Yung DSA',
  'Hanumankind',
  'Ikka',
  'Badshah',
  'Honey Singh',
  'Yo Yo Honey Singh',
  'Arijit Singh',
  'Shubh',
  'Sidhu Moose Wala',
  'Talha Anjum',
  'Talhah Yunus',
  'Young Stunners',
  'Karma',
  'Raga',
  'Emiway Bantai',
  'B Praak',
  'Arjan Dhillon',
  'Guru Randhawa',
  'Navaan Sandhu',
  'King',
  'Anuv Jain',
  'Vishal Mishra',
  'Pritam',
  'Jubin Nautiyal',
  'Darshan Raval',
  'Bayaan',
  'SMG',
  'Panther',
  'Fotty Seven',
  'Dino James',
];

function extractTrackArtistForCircle(track) {
  const title = String(track?.name || '');
  const titleLower = title.toLowerCase();
  for (const name of KNOWN_NORTH_ARTISTS) {
    const norm = name.toLowerCase();
    if (titleLower.includes(norm)) return name;
  }
  const ch = cleanArtistName(track?.artists?.[0]?.name || '');
  if (ch && !LABEL_CHANNEL_RE.test(ch) && ch.length <= 24) {
    return ch;
  }
  // Try parsing leading "Artist - Song" or "Artist | Song"
  const parts = title.split(/\s[-|–—]\s/);
  if (parts.length >= 2) {
    const head = parts[0].replace(/\([^)]*\)/g, '').trim();
    if (head.length >= 2 && head.length <= 24 && !LABEL_CHANNEL_RE.test(head)) {
      return head;
    }
  }
  return '';
}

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

function getGreeting() {
  const h = new Date().getHours();
  const base = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const savedName = getOrCreateUserName();
  return `${base}, ${savedName}`;
}

function cleanArtistName(name) {
  return String(name || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+Official$/i, '')
    .trim();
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
                      {(t.artists || []).map((a) => cleanArtistName(a.name)).filter(Boolean).join(', ')}
                    </p>
                  </div>
                  {durSec > 0 && <span className="qp-duration">{formatTime(durSec)}</span>}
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

const MusicShelfRow = ({ title, tracks, onPlay, onSeeAll }) => {
  if (!tracks?.length) return null;
  return (
    <section className="lib-section">
      <div className="shelf-head">
        <h2 className="section-label" style={{ marginBottom: 0 }}>{title}</h2>
        {onSeeAll && (
          <button type="button" className="shelf-more-btn" onClick={onSeeAll}>
            Show all <FaChevronRight size={10} />
          </button>
        )}
      </div>
      <div className="horizontal-shelf">
        {tracks.map((t, i) => (
          <div
            key={t.id}
            className="music-shelf-card"
            onClick={() => onPlay(tracks, i, title)}
          >
            <div className="playlist-img-wrap music-shelf-art-wrap">
              <img
                src={t.album?.images?.[0]?.url || FALLBACK_COVER}
                alt={t.name}
                className="playlist-img"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_COVER;
                }}
              />
              <div className="playlist-play-fab music-shelf-play-fab">
                <FaPlay size={13} style={{ marginLeft: 2 }} />
              </div>
            </div>
            <p className="playlist-title">{t.name}</p>
            <p className="playlist-subtitle">
              {(t.artists || []).map((a) => cleanArtistName(a.name)).filter(Boolean).join(', ')}
            </p>
          </div>
        ))}
      </div>
    </section>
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
    upsertYouTubePlaylist,
  } = useLocalLibrary();

  const [spotifyPlaylists, setSpotifyPlaylists] = useState([]);
  const [spotifyRecent, setSpotifyRecent] = useState([]);
  const [loading, setLoading] = useState(!isDemoMode());
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showImportYt, setShowImportYt] = useState(false);
  const [ytPlaylistUrl, setYtPlaylistUrl] = useState('');
  const [ytImportLoading, setYtImportLoading] = useState(false);
  const [ytImportError, setYtImportError] = useState('');
  const [trendingSongs, setTrendingSongs] = useState([]);
  const [topAlbums, setTopAlbums] = useState([]);
  const [trendingFull, setTrendingFull] = useState([]);
  const [ytShelves, setYtShelves] = useState([]);
  const [ytQuickPicks, setYtQuickPicks] = useState([]);
  const [regionalShelves, setRegionalShelves] = useState([]);
  const [ytHomeLoading, setYtHomeLoading] = useState(false);
  const [activeChip, setActiveChip] = useState('all');
  const [extraShelves, setExtraShelves] = useState({});
  const [loadingChip, setLoadingChip] = useState('');

  const free = isDemoMode();
  const useYouTubeHome = free && hasYouTubeKey();

  useEffect(() => {
    if (!free) return;
    let cancelled = false;

    // 1. Always load zero-quota regional North India / DHH / Punjabi shelves from iTunes (cached 30 min)
    //    so Home is NEVER blank even if YouTube hits 429 / quota limits!
    const loadRegionalFallback = () => {
      try {
        const cachedReg = JSON.parse(sessionStorage.getItem(REGIONAL_CACHE_KEY) || 'null');
        if (cachedReg && Date.now() - cachedReg.ts < REGIONAL_TTL_MS && Array.isArray(cachedReg.shelves)) {
          setRegionalShelves(cachedReg.shelves);
          return;
        }
      } catch {}

      Promise.allSettled([
        searchITunesTracks('Seedhe Maut KRSNA Divine Raftaar', 16),
        searchITunesTracks('Karan Aujla Diljit Dosanjh Cheema Y', 16),
        searchITunesTracks('Arijit Singh Hindi Hits 2025', 16),
      ]).then(([dhhRes, punRes, hinRes]) => {
        if (cancelled) return;
        const makeCatalogShelf = (id, title, searchQuery, res) => ({
          id,
          title,
          searchQuery,
          tracks: dedupeTracks(res.status === 'fulfilled' ? res.value : [], 12),
        });
        const built = [
          makeCatalogShelf('cat-trending', 'Trending Now', 'trending hindi punjabi hits', hinRes),
          makeCatalogShelf('cat-dhh', 'Desi Hip-Hop & Rap', 'desi hip hop rap', dhhRes),
          makeCatalogShelf('cat-punjabi', 'Punjabi Hits', 'latest punjabi songs', punRes),
        ].filter((s) => s.tracks.length >= 2);
        setRegionalShelves(built);
        try {
          sessionStorage.setItem(REGIONAL_CACHE_KEY, JSON.stringify({ ts: Date.now(), shelves: built }));
        } catch {}
      });
    };

    if (useYouTubeHome) {
      setYtHomeLoading(true);
      loadRegionalFallback();
      // Uses ONLY videos.list?chart=mostPopular (0 search_list quota!)
      fetchYouTubeHomeShelves()
        .then(({ shelves, quickPicks }) => {
          if (cancelled) return;
          setYtShelves(shelves || []);
          setYtQuickPicks(quickPicks || []);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setYtHomeLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    const cached = readDiscoverCache();
    if (cached) {
      setTrendingSongs(cached.songs || []);
      setTopAlbums(cached.albums || []);
      setTrendingFull(cached.audius || []);
      return;
    }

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
  }, [free, useYouTubeHome]);

  const handleSelectChip = async (chip) => {
    setActiveChip(chip.id);
    if (!free || !chip.query || extraShelves[chip.id]) return;
    setLoadingChip(chip.id);
    try {
      // Use iTunes catalog for extra Home chips so we never burn YouTube's 100/day search_list cap!
      const tracks = dedupeTracks(await searchITunesTracks(chip.title || chip.label, 14), 12);
      if (tracks.length) {
        setExtraShelves((prev) => ({
          ...prev,
          [chip.id]: {
            id: `cat-lang-${chip.id}`,
            title: chip.title || chip.label,
            searchQuery: chip.query,
            tracks,
          },
        }));
      }
    } catch {}
    setLoadingChip('');
  };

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

  // Organize shelves cleanly: YouTube chart=mostPopular (0 search_list quota) + North India / DHH / Punjabi shelves
  // Always falls back cleanly to catalog shelves so Home is NEVER blank even on HTTP 429!
  const orderedYtShelves = useMemo(() => {
    if (!useYouTubeHome) return [];
    const ytById = Object.fromEntries(ytShelves.map((s) => [s.id, s]));
    const catById = Object.fromEntries(regionalShelves.map((s) => [s.id, s]));

    const trendingShelf = ytById['yt-trending-north'] || catById['cat-trending'];
    const dhhShelf = catById['cat-dhh'];
    const punjabiShelf = catById['cat-punjabi'];
    const globalShelf = ytById['yt-global-hits'];

    if (activeChip === 'dhh') {
      return [dhhShelf, trendingShelf, punjabiShelf].filter(Boolean);
    }
    if (activeChip === 'hindi') {
      return [catById['cat-trending'] || trendingShelf, dhhShelf, punjabiShelf].filter(Boolean);
    }
    if (activeChip === 'punjabi') {
      return [punjabiShelf, trendingShelf, dhhShelf].filter(Boolean);
    }
    if (activeChip === 'english' && globalShelf) {
      return [globalShelf, trendingShelf, dhhShelf].filter(Boolean);
    }
    if (extraShelves[activeChip]) {
      return [extraShelves[activeChip], trendingShelf, dhhShelf, punjabiShelf].filter(Boolean);
    }
    return [trendingShelf, dhhShelf, punjabiShelf].filter(Boolean);
  }, [useYouTubeHome, ytShelves, regionalShelves, activeChip, extraShelves]);

  // Featured Hero Banner powered by the lead shelf of the active filter
  const heroShelf = orderedYtShelves[0] || null;
  const heroCollage = heroShelf?.tracks?.slice(0, 4) || [];

  // YouTube Music-style Quick Picks at top (up to 16 tracks = 4 slides × 4 compact rows, incl. recent)
  const quickPickTracks = useMemo(() => {
    if (useYouTubeHome) {
      const regAll = regionalShelves.flatMap((s) => s.tracks);
      return dedupeTracks([...recentTracks.slice(0, 4), ...regAll.slice(0, 8), ...ytQuickPicks, ...regAll], 16);
    }
    return dedupeTracks([...recentTracks, ...trendingSongs], 16);
  }, [useYouTubeHome, regionalShelves, ytQuickPicks, recentTracks, trendingSongs]);

  // Regional North India / DHH circular artists (labels stripped out, 0 extra quota!)
  const featuredArtists = useMemo(() => {
    const pool = useYouTubeHome
      ? orderedYtShelves.flatMap((s) => s.tracks)
      : [...trendingSongs, ...recentTracks];
    const seen = new Set();
    const out = [];
    for (const t of pool) {
      const name = extractTrackArtistForCircle(t);
      const key = name.toLowerCase();
      if (!name || name === 'youtube' || key === 'local file' || key === 'unknown artist') continue;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, image: t.album?.images?.[0]?.url || FALLBACK_COVER });
      if (out.length >= 10) break;
    }
    return out;
  }, [useYouTubeHome, orderedYtShelves, trendingSongs, recentTracks]);

  const openPlaylist = (pl) => navigate(`/playlist/${pl.id}`);

  const handlePlayPlaylist = async (e, pl) => {
    e.stopPropagation();
    if (free) {
      if (pl.tracks?.length) playTracks(pl.tracks, 0, pl.name);
      else openPlaylist(pl);
      return;
    }
    try {
      const res = await apiClient.get(`playlists/${pl.id}/tracks?limit=50`);
      const items = (res.data?.items || []).map((it) => it.track).filter(Boolean);
      if (items.length) playTracks(items, 0, pl.name);
      else openPlaylist(pl);
    } catch {
      openPlaylist(pl);
    }
  };

  const playQuickTrack = (list, idx, title) => playTracks(list, idx, title);

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    createPlaylist(newPlaylistName);
    setNewPlaylistName('');
    setShowCreate(false);
  };

  const handleImportYtPlaylist = async (e) => {
    e.preventDefault();
    if (!ytPlaylistUrl.trim() || ytImportLoading) return;
    setYtImportLoading(true);
    setYtImportError('');
    try {
      const { playlist, tracks } = await fetchYouTubePlaylistTracks(ytPlaylistUrl, { maxItems: 50 });
      const savedId = upsertYouTubePlaylist({
        playlistId: playlist.id,
        name: playlist.title,
        description: playlist.channelTitle
          ? `Imported from ${playlist.channelTitle}`
          : 'Imported YouTube playlist',
        tracks,
        thumbnail: playlist.thumbnail,
      });
      setYtPlaylistUrl('');
      setShowImportYt(false);
      if (savedId) navigate(`/playlist/${savedId}`);
    } catch (err) {
      setYtImportError(err?.message || 'Could not import YouTube playlist.');
    } finally {
      setYtImportLoading(false);
    }
  };

  return (
    <div className="screen-container">
      <div className="screen-header">
        <div>
          <h1 className="screen-title">{getGreeting()}</h1>
          <p className="screen-subtitle">
            {free
              ? `${playlists.length} playlists · Discover & stream full music`
              : `${playlists.length} saved playlist${playlists.length === 1 ? '' : 's'} from Spotify`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <LocalFilesDrop
            onTracksLoaded={(tracks, label, kind) => {
              const targetId = upsertLocalPlaylist({ tracks, label, kind });
              if (targetId) navigate(`/playlist/${targetId}`);
            }}
          />
          {useYouTubeHome && (
            <button
              type="button"
              className="compact-import-btn"
              onClick={() => {
                setShowImportYt((s) => !s);
                setShowCreate(false);
                setYtImportError('');
              }}
              title="Import a public YouTube or YouTube Music playlist (uses 0 search quota!)"
            >
              <FaLink size={11} /> Import YT Playlist
            </button>
          )}
          {free && (
            <button
              type="button"
              className="fav-play-all"
              onClick={() => {
                setShowCreate((s) => !s);
                setShowImportYt(false);
              }}
            >
              <FaPlus size={12} /> New Playlist
            </button>
          )}
        </div>
      </div>

      {/* ListenFree & Freefy-inspired top filter chips */}
      {useYouTubeHome && (
        <div className="home-lang-chips" role="tablist" aria-label="Home suggestions">
          {HOME_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              role="tab"
              aria-selected={activeChip === chip.id}
              className={`home-lang-chip ${activeChip === chip.id ? 'active' : ''}`}
              onClick={() => handleSelectChip(chip)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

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

      {showImportYt && useYouTubeHome && (
        <form className="create-pl-bar" onSubmit={handleImportYtPlaylist} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <div style={{ display: 'flex', gap: 8, width: '100%' }}>
            <input
              type="text"
              className="search-input"
              placeholder="Paste YouTube / YT Music playlist link or ID (up to 50 songs, 0 search quota)…"
              value={ytPlaylistUrl}
              onChange={(e) => {
                setYtPlaylistUrl(e.target.value);
                if (ytImportError) setYtImportError('');
              }}
              autoFocus
            />
            <button type="submit" className="fav-play-all" disabled={ytImportLoading}>
              {ytImportLoading ? 'Importing…' : 'Import'}
            </button>
          </div>
          {ytImportError && (
            <span style={{ fontSize: '0.78rem', color: '#fda4af', paddingLeft: 4 }}>
              {ytImportError}
            </span>
          )}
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

      {/* 1. YouTube Music-style Quick Picks carousel at the top (3–4 slides × 4 compact rows) */}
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

      {/* 2. Featured Hero Banner */}
      {useYouTubeHome && (ytHomeLoading || loadingChip === activeChip) && !heroShelf && (
        <div className="home-hero-banner skeleton" style={{ height: 184 }} />
      )}
      {useYouTubeHome && heroShelf && (
        <section
          className="home-hero-banner"
          onClick={() => playQuickTrack(heroShelf.tracks, 0, heroShelf.title)}
        >
          <div className="home-hero-copy">
            <span className="home-hero-eyebrow">FEATURED PLAYLIST</span>
            <h2 className="home-hero-title">
              {activeChip === 'all' ? 'Trending Now' : heroShelf.title}
            </h2>
            <p className="home-hero-sub">
              {heroShelf.tracks.length} tracks picked for right now
            </p>
            <button
              type="button"
              className="home-hero-cta"
              onClick={(e) => {
                e.stopPropagation();
                playQuickTrack(heroShelf.tracks, 0, heroShelf.title);
              }}
            >
              <FaPlay size={11} style={{ marginLeft: 1 }} /> Play Now
            </button>
          </div>

          <div className="home-hero-collage" aria-hidden="true">
            {heroCollage.map((t, idx) => (
              <img
                key={t.id}
                src={t.album?.images?.[0]?.url || FALLBACK_COVER}
                alt=""
                className={`home-hero-tile tile-${idx}`}
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_COVER;
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* 4. Trending Now (region-tuned without showing city name in UI) */}
      {useYouTubeHome && heroShelf && (
        <MusicShelfRow
          title={activeChip === 'all' ? 'Trending Now' : heroShelf.title}
          tracks={heroShelf.tracks}
          onPlay={playQuickTrack}
          onSeeAll={() => navigate('/search', { state: { q: heroShelf.searchQuery } })}
        />
      )}

      {/* 5. Desi Hip-Hop & Rap / Punjabi / remaining curated shelves */}
      {useYouTubeHome &&
        orderedYtShelves.slice(1).map((shelf) => (
          <MusicShelfRow
            key={shelf.id}
            title={shelf.title}
            tracks={shelf.tracks}
            onPlay={playQuickTrack}
            onSeeAll={() => navigate('/search', { state: { q: shelf.searchQuery } })}
          />
        ))}

      {/* 6. Popular Artists (North India / DHH circular avatars, labels filtered out) */}
      {featuredArtists.length >= 3 && (
        <section className="lib-section">
          <div className="shelf-head">
            <h2 className="section-label" style={{ marginBottom: 0 }}>Popular Artists</h2>
          </div>
          <div className="horizontal-shelf artists-shelf">
            {featuredArtists.map((artist) => (
              <button
                key={artist.name}
                type="button"
                className="artist-circle-card"
                onClick={() => navigate('/search', { state: { q: artist.name } })}
              >
                <div className="artist-circle-img-wrap">
                  <img
                    src={artist.image}
                    alt={artist.name}
                    className="artist-circle-img"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_COVER;
                    }}
                  />
                </div>
                <span className="artist-circle-name">{artist.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 7. Your Playlists */}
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

      {/* Fallback only when no YouTube key is configured */}
      {free && !useYouTubeHome && trendingSongs.length > 0 && (
        <MusicShelfRow
          title="Trending Right Now"
          tracks={trendingSongs}
          onPlay={playQuickTrack}
          onSeeAll={() => navigate('/search', { state: { q: 'trending hits 2025' } })}
        />
      )}

      {free && !useYouTubeHome && topAlbums.length > 0 && (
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

      {free && !useYouTubeHome && trendingFull.length > 0 && (
        <MusicShelfRow
          title="Indie & Full Tracks"
          tracks={trendingFull}
          onPlay={playQuickTrack}
          onSeeAll={() => navigate('/search')}
        />
      )}

      {/* Freefy-style 2-column landscape genre & mood grid */}
      {free && (
        <section className="lib-section">
          <h2 className="section-label">Genres &amp; Moods</h2>
          <div className="genre-landscape-grid">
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
