import axios from 'axios';

const AUTH_ENDPOINT = 'https://accounts.spotify.com/authorize';
const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';

export const CLIENT_ID =
  import.meta.env.VITE_SPOTIFY_CLIENT_ID || '3e27750eccfa4c6d8644e5be0d520075';

export const REDIRECT_URI =
  import.meta.env.VITE_SPOTIFY_REDIRECT_URI ||
  `${window.location.origin}`.replace('http://localhost:', 'http://127.0.0.1:');

export const SCOPES = [
  'user-library-read',
  'user-library-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-top-read',
  'user-read-recently-played',
];

const STORAGE_KEYS = {
  accessToken: 'spotify_access_token',
  refreshToken: 'spotify_refresh_token',
  expiresAt: 'spotify_expires_at',
  codeVerifier: 'spotify_pkce_verifier',
  demoMode: 'music_app_demo_mode',
  legacyToken: 'token',
};

// ── PKCE Helpers ──────────────────────────────────────────────────
function randomString(length) {
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (v) => possible[v % possible.length]).join('');
}

async function sha256(plain) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  return crypto.subtle.digest('SHA-256', data);
}

function base64UrlEncode(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export async function redirectToSpotifyAuth() {
  const verifier = randomString(64);
  const hashed = await sha256(verifier);
  const challenge = base64UrlEncode(hashed);

  localStorage.setItem(STORAGE_KEYS.codeVerifier, verifier);
  localStorage.removeItem(STORAGE_KEYS.demoMode);

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPES.join(' '),
    show_dialog: 'true',
  });

  window.location.href = `${AUTH_ENDPOINT}?${params.toString()}`;
}

export async function exchangeCodeForToken(code) {
  const verifier = localStorage.getItem(STORAGE_KEYS.codeVerifier);
  if (!verifier) {
    throw new Error('Missing PKCE code verifier. Please try logging in again.');
  }

  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Token exchange failed');
  }

  saveTokens(data);
  localStorage.removeItem(STORAGE_KEYS.codeVerifier);
  return data.access_token;
}

export async function refreshAccessToken() {
  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
  if (!refreshToken) return null;

  try {
    const body = new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const res = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    const data = await res.json();
    if (!res.ok || !data.access_token) {
      clearAuth();
      return null;
    }

    saveTokens(data);
    return data.access_token;
  } catch {
    return null;
  }
}

function saveTokens({ access_token, refresh_token, expires_in }) {
  const expiresAt = Date.now() + (Number(expires_in) || 3600) * 1000 - 30_000;
  localStorage.setItem(STORAGE_KEYS.accessToken, access_token);
  localStorage.setItem(STORAGE_KEYS.expiresAt, String(expiresAt));
  if (refresh_token) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, refresh_token);
  }
  localStorage.removeItem(STORAGE_KEYS.legacyToken);
  localStorage.removeItem(STORAGE_KEYS.demoMode);
}

export function getStoredToken() {
  return localStorage.getItem(STORAGE_KEYS.accessToken);
}

export function isTokenExpired() {
  const exp = Number(localStorage.getItem(STORAGE_KEYS.expiresAt) || 0);
  return !exp || Date.now() >= exp;
}

export function isDemoMode() {
  return localStorage.getItem(STORAGE_KEYS.demoMode) === 'true';
}

export function enableDemoMode() {
  clearAuth();
  localStorage.setItem(STORAGE_KEYS.demoMode, 'true');
}

export function clearAuth() {
  Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
}

// ── Single Clean Axios Instance (No Stacking Interceptors!) ───────
const apiClient = axios.create({
  baseURL: 'https://api.spotify.com/v1/',
});

let onUnauthorizedCallback = null;
export function setOnUnauthorized(cb) {
  onUnauthorizedCallback = cb;
}

let refreshPromise = null;

apiClient.interceptors.request.use(async (config) => {
  let token = getStoredToken();
  if (token && isTokenExpired()) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
    }
    token = await refreshPromise;
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    delete config.headers.Authorization;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !original._retried) {
      original._retried = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
      clearAuth();
      if (onUnauthorizedCallback) onUnauthorizedCallback();
    }
    return Promise.reject(error);
  }
);

// ── Shared Track Normalizer ───────────────────────────────────────
export function normalizeTrack(item) {
  const t = item?.track ? item.track : item;
  if (!t || !t.id) return null;
  return {
    id: t.id,
    videoId: t.videoId || null,
    youtubeId: t.youtubeId || null,
    ytCandidate: t.ytCandidate || null,
    name: t.name || 'Unknown Track',
    artists: t.artists || t.album?.artists || [],
    album: {
      id: t.album?.id || '',
      name: t.album?.name || 'Single',
      images: t.album?.images || [],
      release_date: t.album?.release_date || '',
    },
    duration_ms: t.duration_ms || 30000,
    full_duration_ms: t.full_duration_ms || t.duration_ms || 30000,
    preview_url: t.preview_url || null,
    external_url:
      t.source === 'local'
        ? ''
        : t.external_url || t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
    genre: t.genre || '',
    source: t.source || 'spotify',
    isDemo: !!t.isDemo,
  };
}

export function extractSpotifyError(err) {
  const status = err?.response?.status;
  const data = err?.response?.data;
  const detail =
    (typeof data === 'string' && data.trim()) ||
    data?.error?.message ||
    data?.error_description ||
    data?.error ||
    err?.message ||
    'Unknown error';
  return { status, detail };
}

export function getAlbumRouteId(track) {
  if (!track) return null;
  const raw = String(track.album?.id || '');
  if (!raw) return null;
  if (track.source === 'itunes') {
    const clean = raw.replace(/^icol_/, '');
    return /^\d+$/.test(clean) ? clean : null;
  }
  if (track.source === 'spotify') {
    return raw;
  }
  return null;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const FALLBACK_COVER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 300'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%231db954' offset='0'/%3E%3Cstop stop-color='%2312141d' offset='1'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='300' height='300' fill='url(%23g)'/%3E%3Ccircle cx='150' cy='150' r='64' fill='none' stroke='rgba(255,255,255,0.45)' stroke-width='8'/%3E%3Ccircle cx='150' cy='150' r='18' fill='rgba(255,255,255,0.85)'/%3E%3C/svg%3E";

export default apiClient;
