import { useEffect, useState } from 'react';
import { FaDownload, FaTimes, FaShareSquare } from 'react-icons/fa';
import BrandLogo from './BrandLogo';
import '../styles/installprompt.css';

const DISMISS_KEY = 'vs_pwa_dismissed_at';
const DISMISS_TTL_MS = 1000 * 60 * 60 * 24 * 3; // Re-ask after 3 days if dismissed

function isRunningStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIOSDevice() {
  const ua = window.navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIOSHint, setShowIOSHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isRunningStandalone()) return;

    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) return;

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setVisible(false);
      setShowIOSHint(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    // On iOS Safari, beforeinstallprompt doesn't exist — show friendly Share → Add to Home Screen guide
    if (isIOSDevice()) {
      const timer = setTimeout(() => {
        setShowIOSHint(true);
        setVisible(true);
      }, 2200);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('beforeinstallprompt', onBeforeInstall);
        window.removeEventListener('appinstalled', onAppInstalled);
      };
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setVisible(false);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="install-banner" role="dialog" aria-label="Install VibeStream app">
      <BrandLogo size={38} />
      <div className="install-text">
        <p className="install-title">Install VibeStream</p>
        {showIOSHint ? (
          <p className="install-sub">
            Tap <FaShareSquare size={11} style={{ verticalAlign: -1, margin: '0 2px' }} /> <strong>Share</strong> → <strong>Add to Home Screen</strong>
          </p>
        ) : (
          <p className="install-sub">Add to your home screen for quick app access</p>
        )}
      </div>

      {!showIOSHint && deferredPrompt && (
        <button type="button" className="install-action-btn" onClick={handleInstall}>
          <FaDownload size={11} /> Install
        </button>
      )}

      <button
        type="button"
        className="install-close-btn"
        onClick={handleDismiss}
        aria-label="Dismiss install prompt"
      >
        <FaTimes size={12} />
      </button>
    </div>
  );
};

export default InstallPrompt;
