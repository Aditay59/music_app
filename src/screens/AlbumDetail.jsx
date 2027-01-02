import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FaArrowLeft,
  FaHeart,
  FaRegHeart,
  FaPlay,
  FaRandom,
  FaSearch,
  FaPlus,
  FaCheck,
  FaMusic,
} from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, formatTime, isDemoMode } from '../Spotify/Spotify';
import { fetchITunesAlbumTracks } from '../services/itunesApi';
import { isYouTubeDiscoveryEnabled, resolveYouTubeAlbumPlaylistMap } from '../services/youtubeApi';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import AddToPlaylistMenu from '../components/AddToPlaylistMenu';
import '../styles/globalStyles.css';
import '../styles/favourites.css';

const AlbumDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const free = isDemoMode();
  const { createPlaylist, addTrackToPlaylist } = useLocalLibrary();
  const { playTracks, currentTrack, isPlaying, isLiked, toggleLike } = usePlayer();

  const [album, setAlbum] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [savedToLib, setSavedToLib] = useState(false);
  const [matchedCount, setMatchedCount] = useState(0);
  const albumMapPromiseRef = useRef(null);
  const albumMapRef = useRef({});

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setSavedToLib(false);
    setMatchedCount(0);
    albumMapRef.current = {};
    albumMapPromiseRef.current = null;

    if (free) {
      fetchITunesAlbumTracks(id)
        .then((res) => {
          if (cancelled) return;
          setAlbum(res.album);
          setTracks(res.tracks);
          // 1-call quota-saving album match (search.list?type=playlist -> playlistItems.list)
          if (res.album?.name && res.tracks?.length && isYouTubeDiscoveryEnabled()) {
            const p = resolveYouTubeAlbumPlaylistMap(res.album.name, res.album.artist, res.tracks)
              .then((map) => {
                if (cancelled || !map) return {};
                albumMapRef.current = map;
                const keys = Object.keys(map);
                if (!keys.length) return map;
                setMatchedCount(keys.length);
                setTracks((prev) =>
                  prev.map((t) => (map[t.id] ? { ...t, ytCandidate: map[t.id] } : t))
                );
                return map;
              })
              .catch(() => ({}));
            albumMapPromiseRef.current = p;
          }
        })
        .catch(() => {
          if (!cancelled) {
            setAlbum(null);
            setTracks([]);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      apiClient
        .get(`albums/${id}`)
        .then((res) => {
          if (cancelled) return;
          const a = res.data;
          setAlbum({
            id: a.id,
            name: a.name,
            artist: (a.artists || []).map((x) => x.name).join(', '),
            image: a.images?.[0]?.url || '',
            release_date: a.release_date || '',
            trackCount: a.total_tracks || 0,
            genre: a.label || '',
          });
          const normalized = (a.tracks?.items || []).map((t) => ({
            ...t,
            album: {
              id: a.id,
              name: a.name,
              release_date: a.release_date || '',
              images: a.images || [],
            },
            source: 'spotify',
          }));
          setTracks(normalized);
        })
        .catch(() => {
          if (!cancelled) {
            setAlbum(null);
            setTracks([]);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [id, free]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.name?.toLowerCase().includes(q) ||
        (t.artists || []).some((a) => a.name?.toLowerCase().includes(q))
    );
  }, [tracks, filter]);

  const attachAlbumYtCandidates = async (list) => {
    let map = albumMapRef.current || {};
    if (!Object.keys(map).length && albumMapPromiseRef.current) {
      try {
        map = (await albumMapPromiseRef.current) || {};
      } catch {}
    }
    if (!Object.keys(map).length) return list;
    return list.map((t) => (map[t.id] ? { ...t, ytCandidate: map[t.id] } : t));
  };

  const handlePlay = async (idx) => {
    const ready = await attachAlbumYtCandidates(filtered);
    playTracks(ready, idx, album?.name || 'Album');
  };

  const handleShufflePlay = async () => {
    if (!tracks.length) return;
    const ready = await attachAlbumYtCandidates(tracks);
    const shuffled = [...ready].sort(() => Math.random() - 0.5);
    playTracks(shuffled, 0, album?.name || 'Album');
  };

  const handleSaveAsPlaylist = () => {
    if (!album || !tracks.length || savedToLib) return;
    const created = createPlaylist(album.name, `Album by ${album.artist}`);
    if (created) {
      for (const t of tracks) {
        addTrackToPlaylist(created.id, t);
      }
      setSavedToLib(true);
    }
  };

  const cover = album?.image || tracks[0]?.album?.images?.[0]?.url || FALLBACK_COVER;

  if (!loading && !album && tracks.length === 0) {
    return (
      <div className="screen-container">
        <button
          type="button"
          className="compact-import-btn"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => navigate(-1)}
        >
          <FaArrowLeft size={12} /> Back
        </button>
        <div className="empty-state">
          <FaMusic size={34} />
          <p>Album not found</p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen-container">
      <button
        type="button"
        className="compact-import-btn"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => navigate(-1)}
      >
        <FaArrowLeft size={12} /> Back
      </button>

      <div
        className="fav-hero"
        style={{ background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(29, 185, 84, 0.14))' }}
      >
        <img
          src={artworkUrl(cover)}
          alt={album?.name || 'Album'}
          style={{
            width: 108,
            height: 108,
            borderRadius: 16,
            objectFit: 'cover',
            flexShrink: 0,
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
          }}
          onError={(e) => {
            e.currentTarget.src = FALLBACK_COVER;
          }}
        />

        <div className="fav-hero-meta profile-hero-meta">
          <span className="fav-pill">
            ALBUM
          </span>
          <h1 className="screen-title" style={{ overflowWrap: 'anywhere' }}>
            {album?.name || 'Loading…'}
          </h1>
          <p className="screen-subtitle">
            {[
              album?.artist,
              album?.release_date?.slice(0, 4),
              `${tracks.length || album?.trackCount || 0} ${(tracks.length || album?.trackCount || 0) === 1 ? 'song' : 'songs'}`,
              matchedCount > 0 ? `${matchedCount} full ready` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {tracks.length > 0 && (
            <>
              <button type="button" className="fav-play-all" onClick={() => handlePlay(0)}>
                <FaPlay size={13} style={{ marginLeft: 2 }} /> Play
              </button>
              <button type="button" className="compact-import-btn" onClick={handleShufflePlay}>
                <FaRandom size={12} /> Shuffle
              </button>
              {free && (
                <button
                  type="button"
                  className="compact-import-btn"
                  onClick={handleSaveAsPlaylist}
                  disabled={savedToLib}
                >
                  {savedToLib ? <FaCheck size={11} color="#1db954" /> : <FaPlus size={11} />}
                  {savedToLib ? 'Saved' : 'Save Playlist'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {tracks.length > 4 && (
        <div className="search-bar-wrap fav-filter">
          <FaSearch className="search-icon" size={14} />
          <input
            className="search-input"
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter songs in this album…"
          />
        </div>
      )}

      {loading ? (
        <div className="track-table">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="track-row skeleton" style={{ height: 56, marginBottom: 8 }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <FaMusic size={30} />
          <p>{filter ? 'No matching tracks' : 'No playable previews in this album'}</p>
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
            const liked = isLiked(track.id);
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
                    src={artworkUrl(track.album?.images?.[0]?.url || cover)}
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
                    className={`card-like-btn ${liked ? 'liked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(track);
                    }}
                    title={liked ? 'Unlike' : 'Like song'}
                  >
                    {liked ? <FaHeart size={12} /> : <FaRegHeart size={12} />}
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

export default AlbumDetail;
