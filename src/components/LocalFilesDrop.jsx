import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useRef, useState } from 'react';
import { FaCloudUploadAlt, FaFolderOpen, FaFileAudio, FaMusic, FaPlay } from 'react-icons/fa';
import { usePlayer } from '../context/PlayerContext';
import { FALLBACK_COVER, formatTime } from '../Spotify/Spotify';
import { extractAudioMetadata, findFolderCover } from '../utils/audioMetadata';
import '../styles/localdrop.css';

const AUDIO_EXT_RE = /\.(mp3|m4a|wav|ogg|flac|aac|opus|webm)$/i;

function isAudioFile(file) {
  return file && (file.type.startsWith('audio/') || AUDIO_EXT_RE.test(file.name));
}

function parseFileName(fileName = '') {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const dashSplit = withoutExt.split(/\s+-\s+/);
  if (dashSplit.length >= 2) {
    return {
      artist: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(' - ').trim(),
    };
  }
  return { artist: 'Local File', title: withoutExt || 'Untitled Track' };
}

function readAudioDuration(url) {
  return new Promise((resolve) => {
    const temp = new Audio();
    temp.preload = 'metadata';
    temp.onloadedmetadata = () => resolve(Number.isFinite(temp.duration) ? temp.duration : 180);
    temp.onerror = () => resolve(180);
    temp.src = url;
  });
}

async function readEntryFiles(entry) {
  if (!entry) return [];
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file((file) => resolve([file]), () => resolve([]));
    });
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const collected = [];
    const readBatch = () =>
      new Promise((resolve) => {
        reader.readEntries(
          async (entries) => {
            if (!entries.length) {
              resolve(collected);
              return;
            }
            for (const child of entries) {
              const sub = await readEntryFiles(child);
              collected.push(...sub);
            }
            resolve(await readBatch());
          },
          () => resolve(collected)
        );
      });
    return readBatch();
  }
  return [];
}

const LocalFilesDrop = ({ onTracksLoaded }) => {
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const { playTracks, currentTrack } = usePlayer();
  const [dragging, setDragging] = useState(false);
  const [loadingCount, setLoadingCount] = useState(0);
  const onTracksLoadedRef = useRef(onTracksLoaded);
  const currentTrackRef = useRef(currentTrack);
  const playTracksRef = useRef(playTracks);

  useEffect(() => {
    onTracksLoadedRef.current = onTracksLoaded;
    currentTrackRef.current = currentTrack;
    playTracksRef.current = playTracks;
  }, [onTracksLoaded, currentTrack, playTracks]);

  const loadAudioFiles = async (rawFiles, label = 'Local', kind = 'single') => {
    const allRaw = Array.from(rawFiles || []);
    const files = allRaw
      .filter(isAudioFile)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!files.length) return;

    const folderCover = kind === 'folder' ? findFolderCover(allRaw) : null;
    setLoadingCount(files.length);
    try {
      const added = await Promise.all(
        files.map(async (file, i) => {
          const blobUrl = URL.createObjectURL(file);
          const fallback = parseFileName(file.name);
          const [durSec, meta] = await Promise.all([
            readAudioDuration(blobUrl),
            extractAudioMetadata(file),
          ]);
          const cover = meta.coverUrl || folderCover?.url || FALLBACK_COVER;
          const coverBlob = meta.coverBlob || folderCover?.blob || null;
          return {
            id: `local_${Date.now()}_${i}_${file.name}`,
            name: meta.title || fallback.title,
            artists: [{ id: 'local_artist', name: meta.artist || fallback.artist }],
            album: {
              id: 'local_album',
              name: meta.album || label,
              release_date: '',
              images: [{ url: cover }],
            },
            duration_ms: Math.round(durSec * 1000),
            full_duration_ms: Math.round(durSec * 1000),
            preview_url: blobUrl,
            external_url: '',
            genre: 'Local',
            source: 'local',
            _file: file,
            _coverBlob: coverBlob,
          };
        })
      );

      const cleanTracks = added.map((item) => {
        const copy = { ...item };
        delete copy._file;
        delete copy._coverBlob;
        return copy;
      });
      onTracksLoadedRef.current?.(added, label, kind);
      if (!currentTrackRef.current) {
        playTracksRef.current?.(cleanTracks, 0, label);
      }
    } finally {
      setLoadingCount(0);
    }
  };

  // Global drag-over overlay: drag MP3s or a whole folder anywhere onto the Library page!
  useEffect(() => {
    let dragDepth = 0;
    const onDragEnter = (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragDepth += 1;
      setDragging(true);
    };
    const onDragOver = (e) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const onDragLeave = () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDragging(false);
    };
    const onDrop = async (e) => {
      e.preventDefault();
      dragDepth = 0;
      setDragging(false);

      const items = e.dataTransfer?.items;
      if (items && items.length > 0 && items[0].webkitGetAsEntry) {
        const allFiles = [];
        let folderLabel = '';
        let droppedFolder = false;
        for (const item of items) {
          const entry = item.webkitGetAsEntry();
          if (entry?.isDirectory && !droppedFolder) {
            droppedFolder = true;
            folderLabel = entry.name;
          }
          const sub = await readEntryFiles(entry);
          allFiles.push(...sub);
        }
        await loadAudioFiles(
          allFiles,
          droppedFolder ? folderLabel : 'Local',
          droppedFolder ? 'folder' : 'single'
        );
        return;
      }
      await loadAudioFiles(e.dataTransfer?.files, 'Local', 'single');
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac,.opus"
        multiple
        hidden
        onChange={(e) => {
          loadAudioFiles(e.target.files, 'Local', 'single');
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        directory=""
        multiple
        hidden
        onChange={(e) => {
          const firstPath = e.target.files?.[0]?.webkitRelativePath || '';
          const folderName = firstPath.split('/')[0] || 'Local Folder';
          loadAudioFiles(e.target.files, folderName, 'folder');
          e.target.value = '';
        }}
      />

      <div className="lib-header-actions">
        <button
          type="button"
          className="compact-import-btn tip-btn"
          data-tooltip="Play local MP3 / M4A / WAV files"
          onClick={() => fileInputRef.current?.click()}
        >
          <FaFileAudio size={12} />
          {loadingCount > 0 ? `Loading ${loadingCount}…` : 'Files'}
        </button>
        <button
          type="button"
          className="compact-import-btn tip-btn"
          data-tooltip="Play an entire music folder"
          onClick={() => folderInputRef.current?.click()}
        >
          <FaFolderOpen size={12} />
          Folder
        </button>
      </div>

      {dragging && (
        <div className="global-drop-overlay">
          <div className="global-drop-card">
            <FaCloudUploadAlt size={42} color="#1db954" />
            <p className="global-drop-title">Drop audio files or a music folder</p>
            <p className="global-drop-sub">MP3 · M4A · WAV · FLAC · OGG — plays instantly offline</p>
          </div>
        </div>
      )}
    </>
  );
};

export const LocalTracksRow = ({ tracks, label }) => {
  const { playTracks } = usePlayer();
  if (!tracks?.length) return null;

  return (
    <section className="lib-section">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <h2 className="section-label" style={{ marginBottom: 0 }}>
          {label || 'Local Files'}
        </h2>
        <span className="source-pill-badge">LOCAL · {tracks.length}</span>
      </div>
      <div className="quick-picks-grid">
        {tracks.slice(0, 8).map((t, i) => {
          const art = t.album?.images?.[0]?.url;
          const hasArt = art && art !== FALLBACK_COVER;
          return (
            <div
              key={t.id}
              className="quick-pick-card"
              onClick={() => {
                playTracks(tracks, i, label || 'Local Files');
              }}
            >
              {hasArt ? (
                <img
                  src={artworkUrl(art)}
                  alt={t.name}
                  className="quick-pick-img"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_COVER;
                  }}
                />
              ) : (
                <div className="local-track-badge">
                  <FaMusic size={15} />
                </div>
              )}
              <div className="quick-pick-text">
                <p className="quick-pick-title">{t.name}</p>
                <p className="quick-pick-artist">
                  {t.artists[0].name} · {formatTime(t.duration_ms / 1000)}
                </p>
              </div>
              <span className="quick-pick-play">
                <FaPlay size={11} style={{ marginLeft: 2 }} />
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default LocalFilesDrop;
