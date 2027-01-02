import '@fontsource-variable/inter';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles/index.css';
import './styles/responsive.css';

// Register Service Worker for full PWA installability & offline app shell
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

// Capture Chromium/Android install prompt silently so Profile can trigger it on demand (no popup banner)
window.__vsInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__vsInstallPrompt = e;
  window.dispatchEvent(new Event('vs-install-ready'));
});
window.addEventListener('appinstalled', () => {
  window.__vsInstallPrompt = null;
  window.dispatchEvent(new Event('vs-install-done'));
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Smoothly dismiss frame-0 HTML splash screen once React has mounted
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.__vsHideSplash?.();
  });
});
