// Free, zero-key, CORS-open music search powered by Apple's public iTunes Search API.
// Returns real 600x600 HD album artwork and real playable 30-second M4A audio previews.

export function upgradeArtwork(url) {
  if (!url) return '';
  return url.replace('100x100bb', '600x600bb').replace('http://', 'https://');
}

export function normalizeITunesTrack(item) {
  if (!item || !item.trackId || !item.previewUrl) return null;
  const cover = upgradeArtwork(item.artworkUrl100 || item.artworkUrl60 || '');
  return {
    id: `it_${item.trackId}`,
    name: item.trackName || 'Unknown Track',
    artists: [{ id: `ia_${item.artistId || item.artistName}`, name: item.artistName || 'Unknown Artist' }],
    album: {
      id: `icol_${item.collectionId || item.collectionName}`,
      name: item.collectionName || 'Single',
      release_date: item.releaseDate ? item.releaseDate.slice(0, 10) : '',
      images: cover ? [{ url: cover }] : [],
    },
    // Preview clip duration is ~30s; store full track ms separately for display
    duration_ms: 30000,
    full_duration_ms: item.trackTimeMillis || 30000,
    preview_url: item.previewUrl.replace('http://', 'https://'),
    external_url: item.trackViewUrl || 'https://music.apple.com/',
    genre: item.primaryGenreName || '',
    source: 'itunes',
  };
}

let jsonpCounter = 0;

function fetchITunesJsonp(baseUrl) {
  return new Promise((resolve, reject) => {
    const cbName = `__vsItunesCb_${Date.now()}_${jsonpCounter += 1}`;
    const script = document.createElement('script');
    const cleanup = () => {
      try {
        delete window[cbName];
      } catch {
        window[cbName] = undefined;
      }
      script.remove();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('iTunes search timed out'));
    }, 10000);

    window[cbName] = (data) => {
      clearTimeout(timer);
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error('Could not reach iTunes Search API'));
    };
    script.src = `${baseUrl}&callback=${encodeURIComponent(cbName)}`;
    document.head.appendChild(script);
  });
}

export async function searchITunesTracks(term, limit = 24) {
  const clean = (term || '').trim();
  if (!clean) return [];
  const query = `search?term=${encodeURIComponent(clean)}&media=music&entity=song&limit=${limit}`;
  const proxyUrl = `/api/itunes/${query}`;
  const directUrl = `https://itunes.apple.com/${query}`;

  // Always prefer same-origin proxy (Vite dev proxy locally, netlify.toml redirect in production)
  let data;
  try {
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error(`Music search failed (${res.status})`);
    data = await res.json();
  } catch (proxyErr) {
    if (import.meta.env.DEV) throw proxyErr;
    // Production fallback if hosted without /api/itunes redirect
    try {
      const res = await fetch(directUrl);
      if (!res.ok) throw new Error(`Music search failed (${res.status})`);
      data = await res.json();
    } catch {
      data = await fetchITunesJsonp(directUrl);
    }
  }
  return (data?.results || []).map(normalizeITunesTrack).filter(Boolean);
}

export const STARTER_PLAYLIST_DEFS = [
  {
    id: 'starter-night-drive',
    name: 'Late Night Vibes',
    description: 'Moody synths & midnight drives',
    query: 'The Weeknd Blinding Lights Starboy',
  },
  {
    id: 'starter-desi-hits',
    name: 'Bollywood & Desi',
    description: 'Top Hindi hits & nostalgic favorites',
    query: 'Arijit Singh Kesariya Tum Hi Ho',
  },
  {
    id: 'starter-global-pop',
    name: 'Global Pop Mix',
    description: 'High-energy chart favorites',
    query: 'Dua Lipa Harry Styles Levitating',
  },
  {
    id: 'starter-chill-focus',
    name: 'Chill & Coding',
    description: 'Lo-fi beats & mellow grooves',
    query: 'lofi chill beats instrumental',
  },
];
