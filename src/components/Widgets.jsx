import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient, { isDemoMode } from '../Spotify/Spotify';
import { searchITunesTracks } from '../services/itunesApi';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { usePlayer } from '../context/PlayerContext';
import WidgetCard from './WidgetCard';
import '../styles/widgets.css';

const Widgets = ({ artistId }) => {
  const navigate = useNavigate();
  const { currentTrack, queue, playTracks } = usePlayer();
  const { playlists: localPlaylists, likedTracks: localLiked, recentTracks: localRecent } = useLocalLibrary();
  const free = isDemoMode();

  const [recommended, setRecommended] = useState([]);
  const [topTracks, setTopTracks] = useState([]);
  const [newReleases, setNewReleases] = useState([]);
  const [myPlaylists, setMyPlaylists] = useState([]);

  // Smart "Recommended Next" songs based on current track's artist & genre (Apple Music / Spotify style)
  useEffect(() => {
    if (!free || !currentTrack) return;
    let cancelled = false;

    const artistName = currentTrack.artists?.[0]?.name || '';
    const genre = currentTrack.genre || '';
    const query = artistName || genre || 'popular hits';

    searchITunesTracks(query, 12)
      .then((results) => {
        if (cancelled) return;
        const queueIds = new Set(queue.map((t) => t.id));
        queueIds.add(currentTrack.id);
        const fresh = results.filter((t) => !queueIds.has(t.id));
        // If every artist track is already in queue, fall back to genre/vibe recommendations
        if (fresh.length >= 3) {
          setRecommended(fresh.slice(0, 4));
        } else if (genre) {
          searchITunesTracks(`${genre} hits`, 10)
            .then((gRes) => {
              if (!cancelled) {
                const gFresh = gRes.filter((t) => !queueIds.has(t.id));
                setRecommended([...fresh, ...gFresh].slice(0, 4));
              }
            })
            .catch(() => setRecommended(fresh.slice(0, 4)));
        } else {
          setRecommended(fresh.slice(0, 4));
        }
      })
      .catch(() => {
        if (!cancelled) setRecommended([]);
      });

    return () => {
      cancelled = true;
    };
  }, [free, currentTrack?.id]);

  useEffect(() => {
    if (free) return;
    let cancelled = false;
    Promise.allSettled([
      apiClient.get('me/top/tracks?limit=3&time_range=short_term'),
      apiClient.get('browse/new-releases?limit=3'),
      apiClient.get('me/playlists?limit=3'),
    ]).then(([topRes, relRes, plRes]) => {
      if (cancelled) return;
      if (topRes.status === 'fulfilled') setTopTracks(topRes.value.data?.items || []);
      if (relRes.status === 'fulfilled') setNewReleases(relRes.value.data?.albums?.items || []);
      if (plRes.status === 'fulfilled') setMyPlaylists(plRes.value.data?.items || []);
    });
    return () => {
      cancelled = true;
    };
  }, [artistId, free]);

  const openPlaylist = (pl) => {
    if (free) {
      if (pl.tracks?.length) {
        playTracks(pl.tracks, 0, pl.name);
      } else {
        navigate('/search');
      }
    } else {
      navigate('/player', { state: { id: pl.id, isPlaylist: true } });
    }
  };

  if (free) {
    return (
      <div className="widget-body">
        {recommended.length > 0 && (
          <WidgetCard
            title="Recommended Next"
            tracks={recommended}
            onTrackClick={(idx) => playTracks(recommended, idx, 'Recommended')}
          />
        )}
        {localRecent.length > 0 && (
          <WidgetCard
            title="Recently Played"
            tracks={localRecent.slice(0, 3)}
            onTrackClick={(idx) => playTracks(localRecent, idx, 'Recently Played')}
          />
        )}
        {localPlaylists.length > 0 && (
          <WidgetCard
            title="Your Playlists"
            featured={localPlaylists.slice(0, 3)}
            onPlaylistClick={(id) => {
              const found = localPlaylists.find((p) => p.id === id);
              if (found) openPlaylist(found);
            }}
          />
        )}
        {localLiked.length > 0 && (
          <WidgetCard
            title="Liked Songs"
            tracks={localLiked.slice(0, 3)}
            onTrackClick={(idx) => playTracks(localLiked, idx, 'Liked Songs')}
          />
        )}
      </div>
    );
  }

  return (
    <div className="widget-body">
      {topTracks.length > 0 && (
        <WidgetCard
          title="Your Top Tracks"
          tracks={topTracks}
          onTrackClick={(idx) => playTracks(topTracks, idx, 'Top Tracks')}
        />
      )}
      {myPlaylists.length > 0 && (
        <WidgetCard
          title="Your Playlists"
          featured={myPlaylists}
          onPlaylistClick={(id) => openPlaylist({ id })}
        />
      )}
      {newReleases.length > 0 && (
        <WidgetCard title="New Releases" newRelease={newReleases} />
      )}
    </div>
  );
};

export default Widgets;
