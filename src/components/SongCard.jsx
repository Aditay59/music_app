import { useState } from 'react';
import Albumimage from './Albumimage';
import Albuminfo from './Albuminfo';
import LyricsPanel from './LyricsPanel';
import { FALLBACK_COVER } from '../Spotify/Spotify';
import '../styles/songcard.css';

const SongCard = ({ track }) => {
  const [mode, setMode] = useState('album'); // 'album' | 'lyrics'
  const src = track?.album?.images?.[0]?.url || FALLBACK_COVER;

  return (
    <div className="songcard-body">
      <div className="side-panel-toggle" style={{ width: '100%' }}>
        <button
          type="button"
          className={`side-panel-btn ${mode === 'album' ? 'active' : ''}`}
          onClick={() => setMode('album')}
        >
          Album
        </button>
        <button
          type="button"
          className={`side-panel-btn ${mode === 'lyrics' ? 'active' : ''}`}
          onClick={() => setMode('lyrics')}
        >
          Lyrics
        </button>
      </div>

      {mode === 'album' ? (
        <>
          <Albumimage url={src} />
          <Albuminfo album={track?.album} total={track ? [track] : []} />
        </>
      ) : (
        <div className="songcard-lyrics-slot">
          <LyricsPanel embedded />
        </div>
      )}
    </div>
  );
};

export default SongCard;
