import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useState } from 'react';
import {
  FaSignOutAlt,
  FaInfinity,
  FaTrash,
  FaSpotify,
  FaMusic,
  FaPen,
  FaCheck,
  FaDice,
  FaSlidersH,
  FaUndo,
  FaMobileAlt,
  FaShareSquare,
  FaPlusSquare,
  FaSyncAlt,
  FaChevronDown,
} from 'react-icons/fa';
import { generateFunkyName, getOrCreateUserName } from '../utils/funkyName';
import apiClient, { FALLBACK_COVER } from '../Spotify/Spotify';
import { DEMO_PROFILE } from '../data/demoData';
import { useLocalLibrary } from '../context/LocalLibraryContext';
import { EQ_BANDS, EQ_PRESETS, usePlayer } from '../context/PlayerContext';
import '../styles/globalStyles.css';
import '../styles/favourites.css';

const Profile = ({ demo, onSignOut }) => {
  const { playlists, likedTracks, recentTracks } = useLocalLibrary();
  const {
    autoplay, toggleAutoplay, eq, toggleEq, setEqBand, applyEqPreset, resetEq,
    mobileAudio, backgroundAudio, preferBackgroundAudio, toggleBackgroundAudio,
  } = usePlayer();
  const [info, setInfo] = useState({
    name: demo ? getOrCreateUserName() : 'Spotify User',
    email: demo ? 'Free Mode · Local Library' : '',
    image: demo ? DEMO_PROFILE.images[0].url : FALLBACK_COVER,
  });
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(info.name);
  const [clearedMsg, setClearedMsg] = useState('');
  const [isInstalled, setIsInstalled] = useState(
    () =>
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
  );
  const [installPrompt, setInstallPrompt] = useState(() => window.__vsInstallPrompt || null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);

  const ua = window.navigator.userAgent || '';
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1);
  const isMacSafari =
    !isIOS && /macintosh/i.test(ua) && /safari/i.test(ua) && !/chrome|crios|chromium|edg|firefox/i.test(ua);

  useEffect(() => {
    const onReady = () => setInstallPrompt(window.__vsInstallPrompt || null);
    const onDone = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      setShowInstallGuide(false);
    };
    window.addEventListener('vs-install-ready', onReady);
    window.addEventListener('vs-install-done', onDone);
    return () => {
      window.removeEventListener('vs-install-ready', onReady);
      window.removeEventListener('vs-install-done', onDone);
    };
  }, []);

  const handleAddToHomeScreen = async () => {
    if (isInstalled) return;
    if (installPrompt) {
      installPrompt.prompt();
      try {
        const { outcome } = await installPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setShowInstallGuide(false);
          flash('Added to Home Screen!');
        }
      } catch {}
      window.__vsInstallPrompt = null;
      setInstallPrompt(null);
      return;
    }
    setShowInstallGuide((open) => !open);
  };

  useEffect(() => {
    if (demo) return;
    apiClient
      .get('me')
      .then((res) => {
        setInfo({
          name: res.data?.display_name || 'Spotify User',
          email: res.data?.email || 'Connected via Spotify PKCE',
          image: res.data?.images?.[0]?.url || FALLBACK_COVER,
        });
      })
      .catch(() => {});
  }, [demo]);

  const flash = (msg) => {
    setClearedMsg(msg);
    setTimeout(() => setClearedMsg(''), 2000);
  };

  const handleSaveName = (e) => {
    e.preventDefault();
    const clean = draftName.trim() || generateFunkyName();
    localStorage.setItem('vs_user_name', clean);
    setInfo((prev) => ({ ...prev, name: clean }));
    setEditingName(false);
    flash('Name updated!');
  };

  const handleRandomName = () => {
    const next = generateFunkyName();
    localStorage.setItem('vs_user_name', next);
    setInfo((prev) => ({ ...prev, name: next }));
    setDraftName(next);
    flash(`New vibe name: ${next}`);
  };

  const clearSearches = () => {
    localStorage.removeItem('vs_recent_searches');
    flash('Cleared recent searches.');
  };

  const clearLyricsOffsets = () => {
    localStorage.removeItem('vs_lyrics_offsets_v1');
    flash('Reset saved lyrics sync offsets.');
  };

  const refreshHomeDiscover = () => {
    sessionStorage.removeItem('vs_home_discover_v1');
    sessionStorage.removeItem('vs_home_discover_v2');
    sessionStorage.removeItem('vs_home_discover_v3');
    sessionStorage.removeItem('vs_home_regional_v1');
    sessionStorage.removeItem('vs_yt_search_backoff_v1');
    localStorage.removeItem('vs_home_yt_v1');
    localStorage.removeItem('vs_home_yt_v2');
    localStorage.removeItem('vs_home_yt_v3');
    localStorage.removeItem('vs_home_yt_v4');
    localStorage.removeItem('vs_home_yt_lang_v1');
    flash('Home shelves will refresh next time you open Library.');
  };

  return (
    <div className="screen-container">
      <div className="screen-header">
        <div>
          <h1 className="screen-title">Profile</h1>
          <p className="screen-subtitle">Account, preferences &amp; storage</p>
        </div>
      </div>

      <div
        className="fav-hero profile-hero"
        style={{ background: 'linear-gradient(135deg, rgba(29, 185, 84, 0.2), rgba(56, 189, 248, 0.12))' }}
      >
        <img
          src={artworkUrl(info.image || FALLBACK_COVER)}
          alt={info.name}
          className="profile-hero-avatar"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_COVER;
          }}
        />
        <div className="fav-hero-meta profile-hero-meta">
          <span className="fav-pill profile-mode-pill">
            {demo ? <FaMusic size={10} /> : <FaSpotify size={11} color="#1db954" />}
            <span>{demo ? 'FREE MODE' : 'SPOTIFY CONNECTED'}</span>
          </span>

          {editingName && demo ? (
            <form onSubmit={handleSaveName} className="profile-name-form">
              <input
                type="text"
                className="search-input profile-name-input"
                value={draftName}
                maxLength={32}
                onChange={(e) => setDraftName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="fav-play-all profile-save-btn">
                <FaCheck size={11} /> Save
              </button>
            </form>
          ) : (
            <div className="profile-name-row">
              <h2 className="screen-title profile-name-title">
                {info.name}
              </h2>
              {demo && (
                <div className="profile-name-actions">
                  <button
                    type="button"
                    className="card-like-btn"
                    onClick={() => {
                      setDraftName(info.name);
                      setEditingName(true);
                    }}
                    title="Edit name"
                    aria-label="Edit name"
                  >
                    <FaPen size={12} />
                  </button>
                  <button
                    type="button"
                    className="card-like-btn"
                    onClick={handleRandomName}
                    title="Generate random funky name"
                    aria-label="Generate random funky name"
                  >
                    <FaDice size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="screen-subtitle profile-hero-sub">{info.email}</p>
        </div>
      </div>

      {/* Top spotlight banner: Add to Home Screen */}
      <div className={`profile-install-banner ${isInstalled ? 'is-installed' : ''}`}>
        <div className="profile-install-banner-row">
          <div className="profile-install-icon-wrap" aria-hidden="true">
            <FaMobileAlt size={17} />
          </div>
          <div className="profile-install-copy">
            <p className="profile-install-title">
              {isInstalled ? 'VibeStream App Installed' : 'Add to Home Screen'}
            </p>
            <p className="profile-install-sub">
              {isInstalled
                ? 'Running as a standalone app on this device'
                : 'Launch fullscreen like a native app in one tap'}
            </p>
          </div>
          {isInstalled ? (
            <span className="install-done-pill">
              <FaCheck size={10} /> Installed
            </span>
          ) : (
            <button
              type="button"
              className="fav-play-all profile-install-btn"
              onClick={handleAddToHomeScreen}
            >
              Add App
            </button>
          )}
        </div>

        {showInstallGuide && !isInstalled && (
          <div className="install-guide-box">
            {isIOS ? (
              <>
                <p className="install-guide-title">Add on iPhone / iPad</p>
                <p className="install-guide-step">
                  1. Tap <FaShareSquare size={12} style={{ verticalAlign: -2, margin: '0 3px', color: '#7dd3fc' }} /> <strong>Share</strong> in Safari&apos;s toolbar
                </p>
                <p className="install-guide-step">
                  2. Scroll &amp; tap <FaPlusSquare size={12} style={{ verticalAlign: -2, margin: '0 3px', color: '#6ee7b7' }} /> <strong>Add to Home Screen</strong>
                </p>
                <p className="install-guide-step">3. Tap <strong>Add</strong> in the top corner</p>
              </>
            ) : isMacSafari ? (
              <>
                <p className="install-guide-title">Add to Dock on Mac (Safari)</p>
                <p className="install-guide-step">
                  1. Click <strong>File</strong> in the top menu bar (or <FaShareSquare size={11} style={{ verticalAlign: -1, margin: '0 2px', color: '#7dd3fc' }} /> <strong>Share</strong>)
                </p>
                <p className="install-guide-step">
                  2. Choose <strong>Add to Dock…</strong> → click <strong>Add</strong>
                </p>
              </>
            ) : (
              <>
                <p className="install-guide-title">Add on this browser</p>
                <p className="install-guide-step">
                  Click the <strong>install icon</strong> in your address bar, or open the menu (<strong>⋮</strong>) → <strong>Install app</strong> / <strong>Add to Home screen</strong>.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      <div className="profile-stats-grid">
        <div className="profile-stat-card">
          <p className="profile-stat-num">{playlists.length}</p>
          <p className="profile-stat-lbl">Playlists</p>
        </div>
        <div className="profile-stat-card">
          <p className="profile-stat-num">{likedTracks.length}</p>
          <p className="profile-stat-lbl">Liked Songs</p>
        </div>
        <div className="profile-stat-card">
          <p className="profile-stat-num">{recentTracks.length}</p>
          <p className="profile-stat-lbl">Recent Tracks</p>
        </div>
      </div>

      {!backgroundAudio && <div className={`profile-card eq-card eq-accordion ${eqOpen ? 'is-open' : ''}`}>
        <div
          role="button"
          tabIndex={0}
          className="eq-accordion-trigger"
          aria-expanded={eqOpen}
          onClick={() => setEqOpen((o) => !o)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setEqOpen((o) => !o);
            }
          }}
        >
          <div className="eq-trigger-left">
            <div className="eq-icon-badge" aria-hidden="true">
              <FaSlidersH size={13} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="eq-title-line">
                <h3 className="section-label" style={{ marginBottom: 0 }}>
                  Audio Equalizer
                </h3>
                <span className={`eq-status-chip ${eq.enabled ? 'active' : ''}`}>
                  {eq.enabled ? eq.preset : 'Off'}
                </span>
              </div>
              <p className="profile-row-sub">
                {eqOpen
                  ? '5-band sound shaping · live on iTunes, Audius & local tracks'
                  : 'Tap to customize 5-band bass, vocal & treble sliders'}
              </p>
            </div>
          </div>

          <div className="eq-header-actions">
            <button
              type="button"
              className={`autoplay-pill ${eq.enabled ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleEq();
              }}
            >
              {eq.enabled ? 'ON' : 'OFF'}
            </button>
            <span className={`eq-chevron ${eqOpen ? 'open' : ''}`} aria-hidden="true">
              <FaChevronDown size={13} />
            </span>
          </div>
        </div>

        <div className={`eq-accordion-body ${eqOpen ? 'open' : ''}`}>
          <div className="eq-accordion-inner">
            <div className="eq-presets-row">
              <div className="eq-presets">
                {Object.keys(EQ_PRESETS).map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`eq-preset-chip ${eq.enabled && eq.preset === name ? 'active' : ''}`}
                    onClick={() => applyEqPreset(name)}
                  >
                    {name}
                  </button>
                ))}
                {eq.enabled && eq.preset === 'Custom' && (
                  <span className="eq-preset-chip custom">Custom</span>
                )}
              </div>
              <button
                type="button"
                className="compact-import-btn"
                onClick={resetEq}
                title="Reset to Flat"
                aria-label="Reset equalizer to Flat"
              >
                <FaUndo size={10} /> Reset
              </button>
            </div>

            <div className={`eq-bands ${eq.enabled ? '' : 'dimmed'}`}>
              {EQ_BANDS.map((band, idx) => {
                const val = eq.gains[idx] ?? 0;
                const pct = ((val + 12) / 24) * 100;
                return (
                  <div key={band.freq} className="eq-band">
                    <span className="eq-db">{val > 0 ? `+${val}` : val}</span>
                    <div className="eq-slider-slot">
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={val}
                        style={{ '--eq-pct': `${pct}%` }}
                        className="eq-slider"
                        aria-label={`${band.label} gain`}
                        onChange={(e) => setEqBand(idx, e.target.value)}
                      />
                    </div>
                    <span className="eq-freq">{band.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>}

      <div className="profile-card">
        <h3 className="section-label" style={{ marginBottom: 4 }}>Preferences</h3>

        {mobileAudio && (
          <div className="profile-row">
            <div>
              <p className="profile-row-title">Background playback</p>
              <p className="profile-row-sub">
                {preferBackgroundAudio === backgroundAudio
                  ? 'Keep supported audio playing when the screen locks. Use device volume. Turn off to use the equalizer.'
                  : 'Reopen VibeStream to apply this change.'}
              </p>
            </div>
            <button
              type="button"
              className={`autoplay-pill ${preferBackgroundAudio ? 'active' : ''}`}
              aria-pressed={preferBackgroundAudio}
              aria-label="Background playback"
              onClick={toggleBackgroundAudio}
            >
              {preferBackgroundAudio ? 'ON' : 'OFF'}
            </button>
          </div>
        )}

        <div className="profile-row">
          <div>
            <p className="profile-row-title">
              <FaInfinity size={12} style={{ marginRight: 6, color: '#1db954' }} />
              Infinity Autoplay
            </p>
            <p className="profile-row-sub">
              Automatically queue similar songs when Up Next finishes
            </p>
          </div>
          <button
            type="button"
            className={`autoplay-pill ${autoplay ? 'active' : ''}`}
            onClick={toggleAutoplay}
          >
            {autoplay ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="profile-row">
          <div>
            <p className="profile-row-title">Refresh Home Shelves</p>
            <p className="profile-row-sub">Fetch a fresh set of Quick Picks, Albums &amp; Trending</p>
          </div>
          <button type="button" className="compact-import-btn" onClick={refreshHomeDiscover}>
            <FaSyncAlt size={10} /> Refresh
          </button>
        </div>

        <div className="profile-row">
          <div>
            <p className="profile-row-title">Recent Searches</p>
            <p className="profile-row-sub">Remove saved search chips</p>
          </div>
          <button type="button" className="compact-import-btn" onClick={clearSearches}>
            <FaTrash size={11} /> Clear
          </button>
        </div>

        <div className="profile-row">
          <div>
            <p className="profile-row-title">Saved Lyrics Sync Offsets</p>
            <p className="profile-row-sub">Reset custom sync alignments back to auto chorus</p>
          </div>
          <button type="button" className="compact-import-btn" onClick={clearLyricsOffsets}>
            Reset
          </button>
        </div>

        {clearedMsg && (
          <p style={{ fontSize: '0.8rem', color: '#6ee7b7', marginTop: 4 }}>{clearedMsg}</p>
        )}
      </div>

      <div className="profile-card">
        <div className="profile-row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <div>
            <p className="profile-row-title">Session</p>
            <p className="profile-row-sub">
              {demo
                ? 'Exit Free Mode and return to the welcome screen'
                : 'Disconnect your Spotify session from this browser'}
            </p>
          </div>
          <button
            type="button"
            className="compact-import-btn"
            style={{ color: '#fda4af', borderColor: 'rgba(244, 63, 94, 0.4)', background: 'rgba(244, 63, 94, 0.12)' }}
            onClick={onSignOut}
          >
            <FaSignOutAlt size={12} /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};

export default Profile;
