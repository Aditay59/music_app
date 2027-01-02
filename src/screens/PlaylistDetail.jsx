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
  FaTrash,
  FaTimes,
  FaMusic,
  FaPen,
  FaCheck,
  FaGripVertical,
} from 'react-icons/fa';
import apiClient, { FALLBACK_COVER, formatTime, isDemoMode } from '../Spotify/Spotify';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import AddToPlaylistMenu from '../components/AddToPlaylistMenu';
import '../styles/globalStyles.css';
import '../styles/favourites.css';

const PlaylistDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const free = isDemoMode();
  const {
    playlists: localPlaylists,
    deletePlaylist,
    renamePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
  } = useLocalLibrary();
  const { playTracks, currentTrack, isPlaying, isLiked, toggleLike } = usePlayer();

  const isLocalId = Boolean(id && (id.startsWith('local_pl_') || id.startsWith('pl_')));
  const useLocal = free || isLocalId;

  const [spotifyPlaylist, setSpotifyPlaylist] = useState(null);
  const [spotifyTracks, setSpotifyTracks] = useState([]);
  const [loading, setLoading] = useState(!useLocal);
  const [filter, setFilter] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [dragState, setDragState] = useState(null); // { from, over }
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const tableRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const cancelMoveListenerRef = useRef(null);
  const activeDragRef = useRef(null); // { from, over, startY, pointerId }
  const suppressClickRef = useRef(false);

  const localPl = useMemo(
    () => (useLocal ? localPlaylists.find((p) => p.id === id) || null : null),
    [useLocal, localPlaylists, id]
  );

  useEffect(() => {
    setEditingName(false);
  }, [id]);

  useEffect(() => {
    if (useLocal || !id) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiClient.get(`playlists/${id}`),
      apiClient.get(`playlists/${id}/tracks?limit=50`),
    ])
      .then(([metaRes, trRes]) => {
        if (cancelled) return;
        setSpotifyPlaylist(metaRes.data);
        setSpotifyTracks((trRes.data?.items || []).map((i) => i.track).filter(Boolean));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [useLocal, id]);

  const playlist = useLocal ? localPl : spotifyPlaylist;
  const tracks = useLocal ? localPl?.tracks || [] : spotifyTracks;

  const canManage = useLocal && Boolean(playlist?.isCustom || playlist?.isLocal);
  const canReorder = useLocal && !filter.trim() && tracks.length > 1;

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (cancelMoveListenerRef.current) {
      window.removeEventListener('pointermove', cancelMoveListenerRef.current);
      cancelMoveListenerRef.current = null;
    }
  };

  const finishDrag = () => {
    cancelLongPress();
    const cur = activeDragRef.current;
    activeDragRef.current = null;
    if (cur && cur.from !== cur.over && playlist?.id) {
      reorderPlaylistTracks(playlist.id, cur.from, cur.over);
    }
    setDragState(null);
    setDragOffsetY(0);
    if (cur) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }
  };

  const beginDrag = (fromIdx, clientY, pointerId) => {
    activeDragRef.current = { from: fromIdx, over: fromIdx, startY: clientY, pointerId };
    setDragState({ from: fromIdx, over: fromIdx });
    setDragOffsetY(0);
    if (navigator.vibrate) {
      try {
        navigator.vibrate(15);
      } catch {
        // ignore if vibration blocked
      }
    }
  };

  const updateDragAtY = (clientY) => {
    const cur = activeDragRef.current;
    if (!cur || !tableRef.current) return;
    setDragOffsetY(clientY - cur.startY);

    // Gentle auto-scroll when dragging close to top/bottom edges of scrollable screen
    const scroller = tableRef.current.closest('.screen-container');
    if (scroller) {
      const sRect = scroller.getBoundingClientRect();
      if (clientY < sRect.top + 64) scroller.scrollTop -= 10;
      else if (clientY > sRect.bottom - 90) scroller.scrollTop += 10;
    }

    const rowEls = Array.from(tableRef.current.querySelectorAll('.track-row[data-row-idx]'));
    let nextOver = cur.over;
    for (const el of rowEls) {
      const r = el.getBoundingClientRect();
      const idx = Number(el.getAttribute('data-row-idx'));
      if (clientY >= r.top && clientY <= r.bottom) {
        nextOver = idx;
        break;
      }
    }
    if (rowEls.length) {
      const firstRect = rowEls[0].getBoundingClientRect();
      const lastRect = rowEls[rowEls.length - 1].getBoundingClientRect();
      if (clientY < firstRect.top) nextOver = 0;
      else if (clientY > lastRect.bottom) nextOver = rowEls.length - 1;
    }

    if (nextOver !== cur.over) {
      cur.over = nextOver;
      setDragState({ from: cur.from, over: nextOver });
    }
  };

  useEffect(() => {
    const onPointerMove = (e) => {
      if (activeDragRef.current) {
        if (e.pointerId !== activeDragRef.current.pointerId) return;
        updateDragAtY(e.clientY);
      }
    };
    const onTouchMove = (e) => {
      if (activeDragRef.current && e.touches?.[0]) {
        e.preventDefault(); // prevent scroll while actively dragging a reordered track
        updateDragAtY(e.touches[0].clientY);
      }
    };
    const onPointerUp = () => {
      if (activeDragRef.current) finishDrag();
      else cancelLongPress();
    };
    const onBlur = () => {
      if (activeDragRef.current) finishDrag();
      else cancelLongPress();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', onBlur);
    return () => {
      cancelLongPress();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [playlist?.id, reorderPlaylistTracks]);

  const handleHandlePointerDown = (e, idx) => {
    if (!canReorder) return;
    e.stopPropagation();
    e.preventDefault();
    beginDrag(idx, e.clientY, e.pointerId);
  };

  const handleRowPointerDown = (e, idx) => {
    if (!canReorder || e.pointerType !== 'touch') return;
    if (e.target.closest('button, input, .add-pl-wrap')) return;
    cancelLongPress();
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;

    const cancelIfMoved = (moveEv) => {
      if (Math.abs(moveEv.clientX - startX) > 8 || Math.abs(moveEv.clientY - startY) > 8) {
        cancelLongPress();
      }
    };

    cancelMoveListenerRef.current = cancelIfMoved;
    window.addEventListener('pointermove', cancelIfMoved);
    longPressTimerRef.current = setTimeout(() => {
      cancelLongPress();
      beginDrag(idx, startY, pointerId);
    }, 280);
  };

  const handleRenameSubmit = (e) => {
    e.preventDefault();
    const clean = draftName.trim();
    if (clean && playlist?.id) {
      renamePlaylist(playlist.id, clean);
    }
    setEditingName(false);
  };

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.name?.toLowerCase().includes(q) ||
        (t.artists || []).some((a) => a.name?.toLowerCase().includes(q)) ||
        t.album?.name?.toLowerCase().includes(q)
    );
  }, [tracks, filter]);

  const handlePlay = (idx) => {
    playTracks(filtered, idx, playlist?.name || 'Playlist');
  };

  const handleShufflePlay = () => {
    if (!tracks.length) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTracks(shuffled, 0, playlist?.name || 'Playlist');
  };

  const handleDeletePlaylist = () => {
    if (!playlist?.id) return;
    deletePlaylist(playlist.id);
    navigate('/');
  };

  if (!loading && !playlist) {
    return (
      <div className="screen-container">
        <button type="button" className="compact-import-btn" style={{ alignSelf: 'flex-start' }} onClick={() => navigate('/')}>
          <FaArrowLeft size={12} /> Back to Library
        </button>
        <div className="empty-state">
          <FaMusic size={34} />
          <p>Playlist not found</p>
        </div>
      </div>
    );
  }

  const cover = playlist?.images?.[0]?.url || tracks[0]?.album?.images?.[0]?.url || FALLBACK_COVER;

  return (
    <div className="screen-container">
      <button
        type="button"
        className="compact-import-btn"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => navigate('/')}
      >
        <FaArrowLeft size={12} /> Library
      </button>

      <div className="fav-hero" style={{ background: 'linear-gradient(135deg, rgba(29, 185, 84, 0.22), rgba(56, 189, 248, 0.14))' }}>
        <img
          src={artworkUrl(cover)}
          alt={playlist?.name || 'Playlist'}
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
            {playlist?.isLocal
              ? playlist.localKind === 'single'
                ? 'LOCAL LIBRARY'
                : 'LOCAL FOLDER'
              : canManage
              ? 'CUSTOM PLAYLIST'
              : 'PLAYLIST'}
          </span>

          {editingName && canManage ? (
            <form onSubmit={handleRenameSubmit} className="profile-name-form">
              <input
                type="text"
                className="search-input profile-name-input"
                value={draftName}
                maxLength={60}
                onChange={(e) => setDraftName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="fav-play-all profile-save-btn">
                <FaCheck size={11} /> Save
              </button>
            </form>
          ) : (
            <div className="profile-name-row">
              <h1 className="screen-title" style={{ overflowWrap: 'anywhere' }}>
                {playlist?.name || 'Loading…'}
              </h1>
              {canManage && (
                <button
                  type="button"
                  className="card-like-btn"
                  onClick={() => {
                    setDraftName(playlist?.name || '');
                    setEditingName(true);
                  }}
                  title="Rename playlist"
                  aria-label="Rename playlist"
                >
                  <FaPen size={13} />
                </button>
              )}
            </div>
          )}

          {playlist?.description && (
            <p className="screen-subtitle">{playlist.description}</p>
          )}
          <p className="screen-subtitle" style={{ marginTop: 4 }}>
            {tracks.length} song{tracks.length === 1 ? '' : 's'}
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
            </>
          )}
          {canManage && (
            <button
              type="button"
              className="compact-import-btn"
              style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.35)' }}
              onClick={handleDeletePlaylist}
              title="Delete playlist"
            >
              <FaTrash size={11} /> Delete
            </button>
          )}
        </div>
      </div>

      {tracks.length > 0 && (
        <div className="search-bar-wrap fav-filter">
          <FaSearch className="search-icon" size={14} />
          <input
            className="search-input"
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter songs in this playlist…"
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
          <FaMusic size={30} />
          <p>{filter ? 'No matching songs' : 'This playlist is empty'}</p>
          <span>
            {playlist?.isLocal
              ? 'Tap Files or Folder in Library to add local songs — they stay saved in this browser!'
              : 'Search for songs and tap "+" to add them here!'}
          </span>
          {!filter && (
            <button
              type="button"
              className="fav-play-all"
              style={{ marginTop: 10 }}
              onClick={() => navigate(playlist?.isLocal ? '/' : '/search')}
            >
              {playlist?.isLocal ? 'Back to Library' : 'Find Songs'}
            </button>
          )}
        </div>
      ) : (
        <div
          ref={tableRef}
          className={`track-table ${canReorder ? 'reorderable' : ''} ${dragState ? 'is-reordering' : ''}`}
        >
          <div className="track-table-head">
            {canReorder && <span className="col-drag" aria-hidden="true" />}
            <span>#</span>
            <span>Title</span>
            <span className="col-album">Album</span>
            <span className="col-date">Released</span>
            <span className="col-dur">Time</span>
          </div>
          {filtered.map((track, idx) => {
            const active = currentTrack?.id === track.id;
            const liked = isLiked(track.id);
            const isDragging = dragState?.from === idx;
            const isDropBefore =
              dragState && dragState.from !== idx && dragState.over === idx && dragState.from > idx;
            const isDropAfter =
              dragState && dragState.from !== idx && dragState.over === idx && dragState.from < idx;
            return (
              <div
                key={track.id || `${idx}`}
                data-row-idx={idx}
                className={`track-row ${active ? 'active' : ''} ${isDragging ? 'dragging' : ''} ${
                  isDropBefore ? 'drop-before' : ''
                } ${isDropAfter ? 'drop-after' : ''}`}
                style={isDragging ? { transform: `translateY(${dragOffsetY}px) scale(1.02)` } : undefined}
                onPointerDown={(e) => handleRowPointerDown(e, idx)}
                onContextMenu={(e) => {
                  if (canReorder && dragState) e.preventDefault();
                }}
                onClick={() => {
                  if (suppressClickRef.current || activeDragRef.current) return;
                  handlePlay(idx);
                }}
              >
                {canReorder && (
                  <button
                    type="button"
                    className="drag-handle col-drag"
                    aria-label="Drag to reorder"
                    title="Drag to reorder"
                    onPointerDown={(e) => handleHandlePointerDown(e, idx)}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <FaGripVertical size={12} />
                  </button>
                )}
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
                    className={`card-like-btn ${liked ? 'liked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(track);
                    }}
                    title={liked ? 'Unlike' : 'Like song'}
                  >
                    {liked ? <FaHeart size={12} /> : <FaRegHeart size={12} />}
                  </button>
                  {free && (
                    <button
                      type="button"
                      className="card-like-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeTrackFromPlaylist(playlist.id, track.id);
                      }}
                      title="Remove from playlist"
                    >
                      <FaTimes size={11} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PlaylistDetail;
