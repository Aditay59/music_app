// Demo catalog so users can preview the full redesign & Spotify Embed previews
// even before updating their Spotify Developer Dashboard redirect URI.

function svgCover(c1, c2, title) {
  const safe = encodeURIComponent(title);
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 320'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='${encodeURIComponent(c1)}'/%3E%3Cstop offset='100%25' stop-color='${encodeURIComponent(c2)}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='320' height='320' fill='url(%23g)'/%3E%3Ccircle cx='250' cy='70' r='90' fill='rgba(255,255,255,0.12)'/%3E%3Ccircle cx='70' cy='250' r='70' fill='rgba(0,0,0,0.18)'/%3E%3Ctext x='26' y='278' font-family='Inter,system-ui,sans-serif' font-size='28' font-weight='800' fill='rgba(255,255,255,0.92)'%3E${safe}%3C/text%3E%3C/svg%3E`;
}

export const DEMO_PROFILE = {
  display_name: 'Demo Listener',
  email: 'demo@vibestream.local',
  images: [{ url: svgCover('#1db954', '#0b132b', 'DS') }],
};

export const DEMO_TRACKS = [
  {
    id: '0VjIjW4GlUZAMYd2vXMi3b',
    name: 'Blinding Lights',
    artists: [{ id: '1Xyo4u8uXC1ZmMpatF05PJ', name: 'The Weeknd' }],
    album: {
      id: '4yP0hdKOZPNshxUOjY0cZj',
      name: 'After Hours',
      release_date: '2020-03-20',
      images: [{ url: svgCover('#e11d48', '#1e1b4b', 'After Hours') }],
    },
    duration_ms: 200040,
    preview_url: null,
    external_url: 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b',
    isDemo: true,
  },
  {
    id: '4Dvkj6JhhA12EX05fT7y2e',
    name: 'As It Was',
    artists: [{ id: '6KImCVD70vtIoJWnq6nGn3', name: 'Harry Styles' }],
    album: {
      id: '5r36AJ6VOJtp00oxSkBZ5h',
      name: "Harry's House",
      release_date: '2022-05-20',
      images: [{ url: svgCover('#f59e0b', '#be123c', 'House') }],
    },
    duration_ms: 167303,
    preview_url: null,
    external_url: 'https://open.spotify.com/track/4Dvkj6JhhA12EX05fT7y2e',
    isDemo: true,
  },
  {
    id: '2Fxmhks0bxGSBdJ92vM42m',
    name: 'bad guy',
    artists: [{ id: '6qqNVTkY8uBg9cP3Jd7DAH', name: 'Billie Eilish' }],
    album: {
      id: '0S0KGZnfBGSIssfF54WSJh',
      name: 'WHEN WE ALL FALL ASLEEP',
      release_date: '2019-03-29',
      images: [{ url: svgCover('#84cc16', '#0f172a', 'Sleep') }],
    },
    duration_ms: 194088,
    preview_url: null,
    external_url: 'https://open.spotify.com/track/2Fxmhks0bxGSBdJ92vM42m',
    isDemo: true,
  },
  {
    id: '6UelMqGlW2jI47F2tF1y3K',
    name: 'Watermelon Sugar',
    artists: [{ id: '6KImCVD70vtIoJWnq6nGn3', name: 'Harry Styles' }],
    album: {
      id: '7xV2TzoaVc0ycW7fwBwAml',
      name: 'Fine Line',
      release_date: '2019-12-13',
      images: [{ url: svgCover('#ec4899', '#0ea5e9', 'Fine Line') }],
    },
    duration_ms: 174000,
    preview_url: null,
    external_url: 'https://open.spotify.com/track/6UelMqGlW2jI47F2tF1y3K',
    isDemo: true,
  },
  {
    id: '3n3Ppam7vgaVa1iaRUc9Lp',
    name: 'Mr. Brightside',
    artists: [{ id: '0C0XlULifJtAgn6ZNCW2eu', name: 'The Killers' }],
    album: {
      id: '4OHNH3sDzIxnmUADXzv2kT',
      name: 'Hot Fuss',
      release_date: '2004-06-15',
      images: [{ url: svgCover('#38bdf8', '#1e293b', 'Hot Fuss') }],
    },
    duration_ms: 222973,
    preview_url: null,
    external_url: 'https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp',
    isDemo: true,
  },
  {
    id: '0e7ipj03S05BNilyu5bRzt',
    name: 'rockstar',
    artists: [{ id: '246dkjvS1zLTtiykXe5h60', name: 'Post Malone' }],
    album: {
      id: '6trNtQUgC8cgbWCqoMYkCR',
      name: 'beerbongs & bentleys',
      release_date: '2018-04-27',
      images: [{ url: svgCover('#f97316', '#18181b', 'Rockstar') }],
    },
    duration_ms: 218146,
    preview_url: null,
    external_url: 'https://open.spotify.com/track/0e7ipj03S05BNilyu5bRzt',
    isDemo: true,
  },
];

export const DEMO_PLAYLISTS = [
  {
    id: 'demo-night-drive',
    name: 'Late Night Drive',
    description: 'Neon synths, moody hooks & midnight cruising',
    images: [{ url: svgCover('#6366f1', '#0f172a', 'Night Drive') }],
    tracks: { total: 4 },
    trackIds: ['0VjIjW4GlUZAMYd2vXMi3b', '2Fxmhks0bxGSBdJ92vM42m', '0e7ipj03S05BNilyu5bRzt', '3n3Ppam7vgaVa1iaRUc9Lp'],
  },
  {
    id: 'demo-morning-boost',
    name: 'Golden Hour Pop',
    description: 'Bright feel-good tracks to start the day',
    images: [{ url: svgCover('#f59e0b', '#ec4899', 'Golden Hour') }],
    tracks: { total: 3 },
    trackIds: ['4Dvkj6JhhA12EX05fT7y2e', '6UelMqGlW2jI47F2tF1y3K', '0VjIjW4GlUZAMYd2vXMi3b'],
  },
  {
    id: 'demo-focus-flow',
    name: 'Coding & Focus',
    description: 'Clean energy while shipping side projects',
    images: [{ url: svgCover('#1db954', '#0284c7', 'Focus Flow') }],
    tracks: { total: 3 },
    trackIds: ['2Fxmhks0bxGSBdJ92vM42m', '3n3Ppam7vgaVa1iaRUc9Lp', '4Dvkj6JhhA12EX05fT7y2e'],
  },
  {
    id: 'demo-all-hits',
    name: 'All Demo Hits',
    description: 'Every sample track in one queue',
    images: [{ url: svgCover('#14b8a6', '#312e81', 'Top Mix') }],
    tracks: { total: DEMO_TRACKS.length },
    trackIds: DEMO_TRACKS.map((t) => t.id),
  },
];

export function getDemoPlaylistTracks(playlistId) {
  const pl = DEMO_PLAYLISTS.find((p) => p.id === playlistId);
  if (!pl) return DEMO_TRACKS;
  return pl.trackIds
    .map((id) => DEMO_TRACKS.find((t) => t.id === id))
    .filter(Boolean);
}
