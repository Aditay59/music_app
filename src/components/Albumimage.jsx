import { artworkUrl } from '../utils/providerAssets';
import { FALLBACK_COVER } from '../Spotify/Spotify';
import '../styles/albumImage.css';

const Albumimage = ({ url }) => {
  const safeUrl = url || FALLBACK_COVER;
  return (
    <div className="albumImage">
      <img
        src={artworkUrl(safeUrl)}
        alt="Album cover"
        className="albumImage-main"
        onError={(e) => {
          e.currentTarget.src = FALLBACK_COVER;
        }}
      />
      <img
        src={artworkUrl(safeUrl)}
        alt=""
        aria-hidden="true"
        className="albumImage-shadow"
      />
    </div>
  );
};

export default Albumimage;
