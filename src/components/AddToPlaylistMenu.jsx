import { useEffect, useRef, useState } from 'react';
import { FaPlus, FaCheck } from 'react-icons/fa';
import { useLocalLibrary } from '../context/LocalLibraryContext';

const AddToPlaylistMenu = ({ track, align = 'right' }) => {
  const { playlists, addTrackToPlaylist, createPlaylist } = useLocalLibrary();
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (!track) return null;

  const handleCreateAndAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const pl = createPlaylist(newName);
    if (pl) {
      addTrackToPlaylist(pl.id, track);
      setNewName('');
      setOpen(false);
    }
  };

  return (
    <div
      ref={wrapRef}
      className="add-pl-wrap"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="card-like-btn add-pl-trigger"
        onClick={() => setOpen((o) => !o)}
        title="Add to playlist"
        aria-label="Add to playlist"
      >
        <FaPlus size={12} />
      </button>

      {open && (
        <div
          className={`add-pl-popover ${align === 'left' ? 'left' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="add-pl-title">Add to playlist</p>
          <div className="add-pl-list">
            {playlists.map((pl) => {
              const has = pl.tracks?.some((t) => t.id === track.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  className="add-pl-item"
                  onClick={() => {
                    addTrackToPlaylist(pl.id, track);
                    setOpen(false);
                  }}
                >
                  <span className="add-pl-name">{pl.name}</span>
                  {has && <FaCheck size={10} color="#1db954" />}
                </button>
              );
            })}
          </div>
          <form className="add-pl-form" onSubmit={handleCreateAndAdd}>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New playlist…"
            />
            <button type="submit">+</button>
          </form>
        </div>
      )}
    </div>
  );
};

export default AddToPlaylistMenu;
