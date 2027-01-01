import '../styles/albumInfo.css';

const GENERIC_ALBUM_LABELS = new Set([
  'youtube',
  'full video · youtube',
  'trending now',
  'bollywood hitlist',
  'global hits',
  'quick picks',
  'desi hip-hop & rap',
  'punjabi hits',
  'discover',
  'audius',
  'local file',
  'local library',
  'playlist',
  'search',
  'unknown album',
  'single',
]);

const Albuminfo = ({ album, total, ytTrack = null }) => {
  const baseTrack = total?.[0] || null;
  const activeTrack = ytTrack || baseTrack;

  const rawAlbumName = String(album?.name || baseTrack?.album?.name || '').trim();
  const isGenericAlbum =
    !rawAlbumName || GENERIC_ALBUM_LABELS.has(rawAlbumName.toLowerCase());

  // When a YouTube video (or shelf/generic source track) plays, show the real song title & artist
  // instead of placeholder shelf labels like "Trending Now", "Quick Picks", or "YouTube".
  const title = ytTrack
    ? activeTrack?.name || baseTrack?.name || 'Now Playing'
    : !isGenericAlbum
      ? rawAlbumName
      : activeTrack?.name || 'Unknown Album';

  const artists =
    (activeTrack?.artists || baseTrack?.artists || album?.artists || [])
      .map((a) => a?.name)
      .filter(Boolean)
      .join(', ') || 'Unknown Artist';

  const release = album?.release_date || baseTrack?.album?.release_date || '';
  const subMeta = ytTrack
    ? !isGenericAlbum
      ? rawAlbumName
      : ''
    : release
      ? `Released ${release}`
      : '';

  return (
    <div className="albumInfo-card">
      <p className="albumName-text">{title}</p>
      <p className="albumInfo-sub">{artists}</p>
      {subMeta && <p className="album-release">{subMeta}</p>}
    </div>
  );
};

export default Albuminfo;
