import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Library from './Library';
import Search from './Search';
import Player from './Player';
import Favourites from './Favourites';
import PlaylistDetail from './PlaylistDetail';
import AlbumDetail from './AlbumDetail';
import Profile from './Profile';
import Sidebar from '../components/Sidebar';
import MiniPlayer from '../components/MiniPlayer';
import YouTubeFallbackModal from '../components/YouTubeFallbackModal';
import Login from '../auth/Login';
import { LocalLibraryProvider } from '../context/LocalLibraryContext';
import { PlayerProvider, usePlayer } from '../context/PlayerContext';
import {
  clearAuth,
  enableDemoMode,
  exchangeCodeForToken,
  getStoredToken,
  isDemoMode,
  isTokenExpired,
  refreshAccessToken,
  setOnUnauthorized,
} from '../Spotify/Spotify';
import '../styles/Home.css';

function measureMiniClip() {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const mini = document.querySelector('.miniplayer');
  if (!mini) {
    const top = Math.max(0, vh - 86);
    return {
      '--clip-top': `${top}px`,
      '--clip-right': '12px',
      '--clip-bottom': '12px',
      '--clip-left': '12px',
      '--clip-radius': '18px',
    };
  }
  const r = mini.getBoundingClientRect();
  return {
    '--clip-top': `${Math.max(0, Math.round(r.top))}px`,
    '--clip-right': `${Math.max(0, Math.round(vw - r.right))}px`,
    '--clip-bottom': `${Math.max(0, Math.round(vh - r.bottom))}px`,
    '--clip-left': `${Math.max(0, Math.round(r.left))}px`,
    '--clip-radius': '18px',
  };
}

const DEFAULT_CLIP = {
  '--clip-top': '88vh',
  '--clip-right': '12px',
  '--clip-bottom': '12px',
  '--clip-left': '12px',
  '--clip-radius': '18px',
};

const AppShell = ({ freeMode, onSignOut, onSwitchToFree }) => {
  const { currentTrack, isPlayerExpanded } = usePlayer();
  const [renderFullPlayer, setRenderFullPlayer] = useState(isPlayerExpanded);
  const [playerVisualState, setPlayerVisualState] = useState(isPlayerExpanded ? 'open' : 'closed');
  const [clipStyle, setClipStyle] = useState(DEFAULT_CLIP);
  const lastClipRef = useRef(DEFAULT_CLIP);
  const mountedRef = useRef(isPlayerExpanded);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;

    if (isPlayerExpanded) {
      const clip = measureMiniClip();
      lastClipRef.current = clip;
      setClipStyle(clip);
      setPlayerVisualState('closed');
      setRenderFullPlayer(true);
      mountedRef.current = true;
      // Wait for <Player /> to mount & paint at the Mini-Player rect before starting the expand transition!
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setPlayerVisualState('open');
        });
      });
    } else if (mountedRef.current) {
      const clip = document.querySelector('.miniplayer') ? measureMiniClip() : lastClipRef.current;
      setClipStyle(clip);
      setPlayerVisualState('closed');
      timer = setTimeout(() => {
        mountedRef.current = false;
        setRenderFullPlayer(false);
      }, 440);
    }

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(timer);
    };
  }, [isPlayerExpanded]);

  const showMiniPlayer = !!currentTrack;
  const coverUrl = currentTrack?.album?.images?.[0]?.url;

  return (
    <div className="main-body">
      {coverUrl && (
        <div
          className="ambient-backdrop"
          style={{ backgroundImage: `url("${artworkUrl(coverUrl)}")` }}
        />
      )}
      <Sidebar demo={freeMode} onSignOut={onSignOut} />
      <div className={`content-area ${showMiniPlayer ? 'with-miniplayer' : ''}`}>
        <Routes>
          <Route path="/" element={<Library onSwitchToFree={onSwitchToFree} />} />
          <Route path="/search" element={<Search onSwitchToFree={onSwitchToFree} />} />
          <Route path="/favourites" element={<Favourites onSwitchToFree={onSwitchToFree} />} />
          <Route path="/playlist/:id" element={<PlaylistDetail />} />
          <Route path="/album/:id" element={<AlbumDetail />} />
          <Route path="/profile" element={<Profile demo={freeMode} onSignOut={onSignOut} />} />
          <Route path="*" element={<Library onSwitchToFree={onSwitchToFree} />} />
        </Routes>
      </div>
      {showMiniPlayer && <MiniPlayer />}
      {renderFullPlayer && (
        <div
          className={`full-player-overlay ${playerVisualState === 'open' ? 'is-open' : 'is-closed'}`}
          style={clipStyle}
        >
          {coverUrl && (
            <div
              className="ambient-backdrop"
              style={{ backgroundImage: `url("${artworkUrl(coverUrl)}")`, opacity: 0.72 }}
            />
          )}
          <div className="full-player-overlay-inner">
            <Player />
          </div>
        </div>
      )}
      <YouTubeFallbackModal />
    </div>
  );
};

const Home = () => {
  const [token, setToken] = useState('');
  const [freeMode, setFreeMode] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    setOnUnauthorized(() => {
      setToken('');
      setFreeMode(false);
      setAuthError('Your Spotify session expired. Please sign in again.');
    });

    async function initAuth() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const errorParam = params.get('error');

      if (errorParam) {
        window.history.replaceState({}, document.title, window.location.pathname);
        setAuthError(errorParam);
        setInitializing(false);
        return;
      }

      if (code) {
        window.history.replaceState({}, document.title, window.location.pathname);
        try {
          const newToken = await exchangeCodeForToken(code);
          setToken(newToken);
          setFreeMode(false);
          setAuthError('');
        } catch (err) {
          clearAuth();
          setAuthError(err.message || 'Could not complete Spotify login.');
        }
        setInitializing(false);
        return;
      }

      if (isDemoMode()) {
        setFreeMode(true);
        setInitializing(false);
        return;
      }

      const existing = getStoredToken();
      if (existing) {
        if (isTokenExpired()) {
          const refreshed = await refreshAccessToken();
          if (refreshed) setToken(refreshed);
          else clearAuth();
        } else {
          setToken(existing);
        }
      }

      setInitializing(false);
    }

    initAuth();
  }, []);

  const handleEnterFreeMode = () => {
    enableDemoMode();
    setAuthError('');
    setToken('');
    setFreeMode(true);
  };

  const handleSignOut = () => {
    clearAuth();
    setToken('');
    setFreeMode(false);
    window.history.replaceState({}, document.title, '/');
  };

  if (initializing) {
    return (
      <div className="login-page">
        <div className="boot-spinner" />
        <p style={{ color: '#94a3b8', marginTop: 14, fontSize: 13 }}>
          Loading VibeStream…
        </p>
      </div>
    );
  }

  if (!token && !freeMode) {
    return <Login authError={authError} onEnterFreeMode={handleEnterFreeMode} />;
  }

  return (
    <Router>
      <LocalLibraryProvider>
        <PlayerProvider>
          <AppShell
            freeMode={freeMode}
            onSignOut={handleSignOut}
            onSwitchToFree={handleEnterFreeMode}
          />
        </PlayerProvider>
      </LocalLibraryProvider>
    </Router>
  );
};

export default Home;
