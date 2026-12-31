import '../styles/albumInfo.css';

const Albuminfo = ({ album, total }) => {
  const track = total?.[0];
  const name = album?.name || track?.album?.name || 'Unknown Album';
  const artists = (track?.artists || album?.artists || []).map((a) => a.name).join(', ') || 'Unknown Artist';
  const release = album?.release_date || track?.album?.release_date || '';

  return (
    <div className="albumInfo-card">
      <p className="albumName-text">{name}</p>
      <p className="albumInfo-sub">{artists}</p>
      {release && <p className="album-release">Released {release}</p>}
    </div>
  );
};

export default Albuminfo;
