import { useState } from 'react';
import { FaSpotify, FaPlay, FaUser } from 'react-icons/fa';
import BrandLogo from '../components/BrandLogo';
import { generateFunkyName } from '../utils/funkyName';
import { redirectToSpotifyAuth } from '../Spotify/Spotify';
import '../styles/Login.css';

const Login = ({ authError, onEnterFreeMode }) => {
  const [name, setName] = useState(() => localStorage.getItem('vs_user_name') || '');
  const [loading, setLoading] = useState(false);

  const handleStartFree = (e) => {
    e?.preventDefault();
    const clean = name.trim() || generateFunkyName();
    localStorage.setItem('vs_user_name', clean);
    onEnterFreeMode(clean);
  };

  const handleSpotifyLogin = async () => {
    setLoading(true);
    try {
      await redirectToSpotifyAuth();
    } catch {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-glow login-glow-1" />
      <div className="login-glow login-glow-2" />

      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={54} />
          <div>
            <h1 className="login-title">VibeStream</h1>
            <p className="login-subtitle">Music Discovery &amp; Preview Player</p>
          </div>
        </div>

        <p className="login-desc">
          Search millions of songs, play <strong>real 30-second previews</strong>, sync live lyrics, build playlists, and drop your own MP3s — <strong>zero login required</strong>.
        </p>

        {authError && (
          <div className="login-error">
            <strong>Spotify auth error:</strong> {authError}
          </div>
        )}

        <form onSubmit={handleStartFree} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="search-bar-wrap" style={{ maxWidth: '100%' }}>
            <FaUser className="search-icon" size={13} />
            <input
              type="text"
              className="search-input"
              placeholder="Enter your name (optional)"
              value={name}
              maxLength={32}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <button type="submit" className="login-btn">
            <FaPlay size={14} style={{ marginLeft: 2 }} />
            Start Listening Free
          </button>
        </form>

        <button className="demo-btn" onClick={handleSpotifyLogin} disabled={loading}>
          <FaSpotify size={16} color="#1db954" />
          {loading ? 'Redirecting…' : 'Sign in with Spotify (Premium required)'}
        </button>
      </div>
    </div>
  );
};

export default Login;
