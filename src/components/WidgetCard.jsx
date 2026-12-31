import WidgetEntry from './WidgetEntry';
import { FALLBACK_COVER } from '../Spotify/Spotify';
import '../styles/widgetscard.css';

const WidgetCard = ({ title, tracks, featured, newRelease, onTrackClick, onPlaylistClick }) => {
  return (
    <div className="widgetcard-body">
      <p className="widget-title">{title}</p>

      {tracks?.map((track, index) => (
        <div
          key={track.id || index}
          className="widget-clickable"
          onClick={() => onTrackClick?.(index)}
        >
          <WidgetEntry
            title={track?.name}
            subtitle={(track?.artists || []).map((a) => a.name).join(', ')}
            image={track?.album?.images?.[2]?.url || track?.album?.images?.[0]?.url || FALLBACK_COVER}
          />
        </div>
      ))}

      {featured?.map((playlist, index) => {
        const songCount = Array.isArray(playlist?.tracks)
          ? playlist.tracks.length
          : (playlist?.tracks?.total ?? 0);
        return (
          <div
            key={playlist.id || index}
            className="widget-clickable"
            onClick={() => onPlaylistClick?.(playlist.id)}
          >
            <WidgetEntry
              title={playlist?.name}
              subtitle={`${songCount} song${songCount === 1 ? '' : 's'}`}
              image={playlist?.images?.[0]?.url || FALLBACK_COVER}
            />
          </div>
        );
      })}

      {newRelease?.map((album, index) => (
        <WidgetEntry
          key={album.id || index}
          title={album?.name}
          subtitle={album?.artists?.[0]?.name || 'Album'}
          image={album?.images?.[2]?.url || album?.images?.[0]?.url || FALLBACK_COVER}
        />
      ))}
    </div>
  );
};

export default WidgetCard;
