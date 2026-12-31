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

async function fetchITunesJson(path) {
  const proxyUrl = `/api/itunes/${path}`;
  const directUrl = `https://itunes.apple.com/${path}`;

  try {
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error(`Music search failed (${res.status})`);
    return await res.json();
  } catch (proxyErr) {
    if (import.meta.env.DEV) throw proxyErr;
    try {
      const res = await fetch(directUrl);
      if (!res.ok) throw new Error(`Music search failed (${res.status})`);
      return await res.json();
    } catch {
      return await fetchITunesJsonp(directUrl);
    }
  }
}

const ITUNES_VARIANT_RE =
  /\b(remix|lofi|lo-fi|flip|vocals only|slowed|reverb|8d|nightcore|sped up|karaoke|instrumental|cover|tribute|parody|acoustic|live|concert)\b/i;

export async function searchITunesTracks(term, limit = 24) {
  const clean = (term || '').trim();
  if (!clean) return [];
  const fetchLimit = Math.max(20, Math.min(50, limit));
  const data = await fetchITunesJson(
    `search?term=${encodeURIComponent(clean)}&media=music&entity=song&limit=${fetchLimit}`
  );
  const raw = (data?.results || []).map(normalizeITunesTrack).filter(Boolean);
  const qLower = clean.toLowerCase();
  const wantsVariant = ITUNES_VARIANT_RE.test(qLower);

  // Gently prioritize original studio recordings over remix/lofi/vocals-only variants
  if (!wantsVariant && raw.length > 1) {
    raw.sort((a, b) => {
      const aVar = ITUNES_VARIANT_RE.test(a.name) ? 1 : 0;
      const bVar = ITUNES_VARIANT_RE.test(b.name) ? 1 : 0;
      return aVar - bVar;
    });
  }
  return raw.slice(0, limit);
}

export async function searchITunesByGenre(genreTerm, limit = 18) {
  const clean = (genreTerm || '').trim();
  if (!clean) return [];
  const data = await fetchITunesJson(
    `search?term=${encodeURIComponent(clean)}&media=music&entity=song&attribute=genreTerm&limit=${limit}`
  );
  return (data?.results || []).map(normalizeITunesTrack).filter(Boolean);
}

export async function searchITunesAlbumsByGenre(genreTerm, limit = 10) {
  const clean = (genreTerm || '').trim();
  if (!clean) return [];
  const data = await fetchITunesJson(
    `search?term=${encodeURIComponent(clean)}&media=music&entity=album&attribute=genreTerm&limit=${limit}`
  );
  return (data?.results || []).map(normalizeITunesAlbum).filter(Boolean);
}

export function normalizeITunesAlbum(item) {
  if (!item || !item.collectionId || !item.collectionName) return null;
  const cover = upgradeArtwork(item.artworkUrl100 || item.artworkUrl60 || '');
  return {
    id: String(item.collectionId),
    collectionId: item.collectionId,
    name: item.collectionName,
    artist: item.artistName || 'Various Artists',
    image: cover,
    release_date: item.releaseDate ? item.releaseDate.slice(0, 10) : '',
    trackCount: Number(item.trackCount) || 0,
    genre: item.primaryGenreName || '',
    external_url: item.collectionViewUrl || 'https://music.apple.com/',
    source: 'itunes',
  };
}

export async function searchITunesAlbums(term, limit = 10) {
  const clean = (term || '').trim();
  if (!clean) return [];
  const data = await fetchITunesJson(
    `search?term=${encodeURIComponent(clean)}&media=music&entity=album&limit=${limit}`
  );
  return (data?.results || []).map(normalizeITunesAlbum).filter(Boolean);
}

export async function fetchITunesAlbumTracks(collectionId) {
  if (!collectionId) return { album: null, tracks: [] };
  const data = await fetchITunesJson(
    `lookup?id=${encodeURIComponent(collectionId)}&entity=song`
  );
  const results = data?.results || [];
  const albumRaw = results.find((r) => r.wrapperType === 'collection') || null;
  const tracks = results
    .filter((r) => r.wrapperType === 'track')
    .map(normalizeITunesTrack)
    .filter(Boolean);
  return {
    album: albumRaw ? normalizeITunesAlbum(albumRaw) : null,
    tracks,
  };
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
