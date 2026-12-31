import { useEffect, useMemo, useRef, useState } from 'react';
import { FaMusic, FaUndo, FaCheckCircle } from 'react-icons/fa';
import { detectChorusOffset, fetchLyrics } from '../services/lyricsApi';
import { usePlayer } from '../context/PlayerContext';
import { formatTime } from '../Spotify/Spotify';
import '../styles/lyrics.css';

const OFFSETS_KEY = 'vs_lyrics_offsets_v1';

function readOffsets() {
  try {
    return JSON.parse(localStorage.getItem(OFFSETS_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveOffsetForTrack(trackId, offsetSec) {
  if (!trackId) return;
  try {
    const map = readOffsets();
    map[trackId] = Math.round(offsetSec * 10) / 10;
    localStorage.setItem(OFFSETS_KEY, JSON.stringify(map));
  } catch {}
}

function clearOffsetForTrack(trackId) {
  if (!trackId) return;
  try {
    const map = readOffsets();
    delete map[trackId];
    localStorage.setItem(OFFSETS_KEY, JSON.stringify(map));
  } catch {}
}

const LyricsPanel = ({ embedded = false }) => {
  const { currentTrack, progress, isPlaying } = usePlayer();
  const [lyrics, setLyrics] = useState({ synced: [], plain: '', instrumental: false });
  const [loading, setLoading] = useState(false);
  const [offsetSec, setOffsetSec] = useState(0);
  const [syncSource, setSyncSource] = useState('auto'); // 'auto' | 'saved'
  const activeLineRef = useRef(null);
  const scrollBoxRef = useRef(null);

  useEffect(() => {
    if (!currentTrack?.id) return;
    let cancelled = false;
    setLoading(true);

    fetchLyrics(currentTrack)
      .then((res) => {
        if (cancelled) return;
        setLyrics(res);

        // Full-length tracks (Spotify, Audius, Local MP3) play from 0:00 — exact sync!
        if (currentTrack.source !== 'itunes') {
          setOffsetSec(0);
          setSyncSource('saved');
          return;
        }

        // For 30s iTunes preview: prefer saved exact offset, else auto-detect chorus!
        const saved = readOffsets()[currentTrack.id];
        if (typeof saved === 'number' && Number.isFinite(saved)) {
          setOffsetSec(saved);
          setSyncSource('saved');
        } else {
          const fullSec = Math.round((currentTrack.full_duration_ms || 180000) / 1000);
          const autoOffset = detectChorusOffset(res.synced, fullSec);
          setOffsetSec(autoOffset);
          setSyncSource('auto');
        }
      })
      .catch(() => {
        if (!cancelled) setLyrics({ synced: [], plain: '', instrumental: false });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  const effectiveTime = progress + offsetSec;
  const maxOffset = Math.max(
    180,
    Math.round((currentTrack?.full_duration_ms || 210000) / 1000)
  );

  const activeIndex = useMemo(() => {
    if (!lyrics.synced.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].time <= effectiveTime + 0.15) idx = i;
      else break;
    }
    return idx;
  }, [lyrics.synced, effectiveTime]);

  useEffect(() => {
    const box = scrollBoxRef.current;
    const line = activeLineRef.current;
    if (!line || !box) return;
    // Scroll ONLY the internal lyrics container (never scrollIntoView, which drags parent overlays/bars!)
    const targetTop = line.offsetTop - box.clientHeight / 2 + line.offsetHeight / 2;
    box.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex, isPlaying]);

  const applyManualOffset = (nextOffset) => {
    const clamped = Math.max(0, Math.min(maxOffset, nextOffset));
    setOffsetSec(clamped);
    setSyncSource('saved');
    saveOffsetForTrack(currentTrack?.id, clamped);
  };

  const resetToAuto = () => {
    clearOffsetForTrack(currentTrack?.id);
    const fullSec = Math.round((currentTrack?.full_duration_ms || 180000) / 1000);
    setOffsetSec(
      currentTrack?.source === 'itunes' ? detectChorusOffset(lyrics.synced, fullSec) : 0
    );
    setSyncSource('auto');
  };

  return (
    <div className={`lyrics-container ${embedded ? 'embedded' : ''}`}>
      <div className="lyrics-header">
        <div>
          <p className="upNext">Lyrics</p>
          <span className="queue-count">
            {lyrics.synced.length > 0 ? (
              syncSource === 'saved' ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#6ee7b7' }}>
                  <FaCheckCircle size={10} /> Synced &amp; saved
                </span>
              ) : (
                'Auto-aligned to chorus · Tap line if off'
              )
            ) : lyrics.plain ? (
              'Full lyrics'
            ) : (
              'via LRCLIB'
            )}
          </span>
        </div>

        {lyrics.synced.length > 0 && currentTrack?.source === 'itunes' && (
          <div className="lyrics-nudge-group">
            <button
              type="button"
              className="lyrics-nudge-btn"
              onClick={() => applyManualOffset(offsetSec - 1)}
              title="Back 1 second"
            >
              -1s
            </button>
            <button
              type="button"
              className="lyrics-nudge-btn"
              onClick={() => applyManualOffset(offsetSec + 1)}
              title="Forward 1 second"
            >
              +1s
            </button>
            {syncSource === 'saved' && (
              <button
                type="button"
                className="lyrics-nudge-btn"
                onClick={resetToAuto}
                title="Reset to auto chorus guess"
              >
                <FaUndo size={9} />
              </button>
            )}
          </div>
        )}
      </div>

      {lyrics.synced.length > 0 && currentTrack?.source === 'itunes' && (
        <div className="lyrics-offset-row">
          <span className="lyrics-offset-label">Pos</span>
          <input
            type="range"
            className="mini-range"
            min={0}
            max={maxOffset}
            step={0.5}
            value={offsetSec}
            onChange={(e) => applyManualOffset(Number(e.target.value))}
            style={{ '--pct': `${(offsetSec / maxOffset) * 100}%` }}
          />
          <span className="lyrics-offset-val">{formatTime(offsetSec)}</span>
        </div>
      )}

      <div className="lyrics-scroll" ref={scrollBoxRef}>
        {loading ? (
          <div className="lyrics-loading">
            {Array.from({ length: 7 }).map((_, i) => (
              <div
                key={i}
                className="skeleton"
                style={{ height: 16, width: `${55 + (i % 3) * 16}%`, marginBottom: 12 }}
              />
            ))}
          </div>
        ) : lyrics.synced.length > 0 ? (
          lyrics.synced.map((line, i) => {
            const isActive = i === activeIndex;
            const isPast = activeIndex >= 0 && i < activeIndex;
            return (
              <button
                key={`${line.time}-${i}`}
                type="button"
                ref={isActive ? activeLineRef : null}
                className={`lyric-line ${isActive ? 'active' : isPast ? 'past' : ''}`}
                onClick={() => applyManualOffset(line.time - progress)}
              >
                <span className="lyric-text">{line.text}</span>
                <span className="lyric-time">{formatTime(line.time)}</span>
              </button>
            );
          })
        ) : lyrics.plain ? (
          <div className="lyrics-plain">{lyrics.plain}</div>
        ) : lyrics.instrumental ? (
          <div className="lyrics-empty">
            <FaMusic size={24} />
            <p>Instrumental track</p>
          </div>
        ) : (
          <div className="lyrics-empty">
            <FaMusic size={24} />
            <p>No lyrics found for this track.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LyricsPanel;
