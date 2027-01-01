// Local Node.js regression & discovery provider smoke test.
// Run: node scripts/discovery-smoke-test.mjs
// Does NOT modify app state or print API keys.

import fs from 'fs';
import { normalizeDiscoveryCandidate, PROVIDER_IDS } from '../src/services/discovery/types.js';

function readEnvKey(name) {
  try {
    const env = fs.readFileSync(new URL('../.env', import.meta.url), 'utf8');
    const re = new RegExp(`^${name}=(.+)$`, 'm');
    return (env.match(re)?.[1] || '').trim();
  } catch {
    return '';
  }
}

async function timedJson(url) {
  const t0 = Date.now();
  const res = await fetch(url);
  const ms = Date.now() - t0;
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, ms, data };
}

(async () => {
  console.log('=== VibeStream Discovery Provider Smoke Test ===');

  // 1. Contract check
  const sample = normalizeDiscoveryCandidate({
    provider: PROVIDER_IDS.ITUNES,
    id: '123',
    title: 'Starboy',
    artist: 'The Weeknd',
    durationSec: 230.4,
    playbackType: 'preview',
  });
  console.log('Contract check:', sample.isFullLength === false && sample.durationSec === 230 ? 'PASS' : 'FAIL');

  // 2. iTunes metadata check
  const it = await timedJson('https://itunes.apple.com/search?term=Starboy+The+Weeknd&media=music&entity=song&limit=5');
  console.log(`iTunes: HTTP ${it.status} (${it.ms}ms) hits=${it.data?.results?.length || 0}`);

  // 3. Audius check
  const au = await timedJson('https://api.audius.co/v1/tracks/search?query=Flowers+Miley+Cyrus&app_name=VibeStream&limit=5');
  console.log(`Audius: HTTP ${au.status} (${au.ms}ms) hits=${au.data?.data?.length || 0}`);

  // 4. YouTube Data API v3 (playlistItems 0-search-quota + search.list status)
  const ytKey = readEnvKey('VITE_YOUTUBE_API_KEY');
  if (ytKey) {
    const pl = await timedJson(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=PLRd2up1W4qWQ&maxResults=15&key=${encodeURIComponent(ytKey)}`
    );
    console.log(`YT playlistItems (Area 51): HTTP ${pl.status} (${pl.ms}ms) tracks=${pl.data?.items?.length || 0}`);

    const sr = await timedJson(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q=Starboy+The+Weeknd&key=${encodeURIComponent(ytKey)}`
    );
    console.log(`YT search.list: HTTP ${sr.status} (${sr.ms}ms) ${sr.ok ? 'OK' : sr.data?.error?.status || 'ERR'}`);
  } else {
    console.log('YT Data API: skipped (no VITE_YOUTUBE_API_KEY in .env)');
  }

  // 5. Local /api/yt-search-backup dev middleware check
  try {
    const bk = await timedJson('http://localhost:5173/api/yt-search-backup?q=Starboy+The+Weeknd');
    console.log(`Local /api/yt-search-backup: HTTP ${bk.status} (${bk.ms}ms) configured=${bk.data?.configured} candidates=${bk.data?.candidates?.length || 0}`);
  } catch (err) {
    console.log(`Local /api/yt-search-backup: skipped (${err.message})`);
  }
})();
