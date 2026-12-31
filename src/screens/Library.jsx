import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaPlay, FaMusic, FaPlus } from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, extractSpotifyError, isDemoMode } from '../Spotify/Spotify';
import { getOrCreateUserName } from '../utils/funkyName';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import LocalFilesDrop from '../components/LocalFilesDrop';
import '../styles/globalStyles.css';
import '../styles/library.css';

function getGreeting() {
  const h = new Date().getHours();
  const base = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const savedName = getOrCreateUserName();
  return `${base}, ${savedName}`;
}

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

  const free = isDemoMode();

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
  const recentTracks = free ? localRecent : spotifyRecent;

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
          <h2 className="section-label">Jump Back In</h2>
          <div className="quick-picks-grid">
            {recentTracks.map((t, i) => (
              <div
                key={t.id || i}
                className="quick-pick-card"
                onClick={() => playQuickTrack(recentTracks, i, 'Recently Played')}
              >
                <img
                  src={t.album?.images?.[0]?.url || FALLBACK_COVER}
                  alt={t.name}
                  className="quick-pick-img"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_COVER;
                  }}
                />
                <div className="quick-pick-text">
                  <p className="quick-pick-title">{t.name}</p>
                  <p className="quick-pick-artist">
                    {(t.artists || []).map((a) => a.name).join(', ')}
                  </p>
                </div>
                <span className="quick-pick-play">
                  <FaPlay size={11} style={{ marginLeft: 2 }} />
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default Library;
