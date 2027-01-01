// Official MetaBrainz ListenBrainz open-data discovery adapter (https://listenbrainz.readthedocs.io/).
// Live-verified endpoint: GET /1/lb-radio/tags?tag={tag}&pop_begin=0&pop_end=100&count={n}
// Returns HTTP 200 with Access-Control-Allow-Origin: * (anonymous, no API key needed).
// Returns recording MBIDs & popularity scores ONLY (no track title, no YouTube videoIds, no playback).
const LB_BASE = 'https://api.listenbrainz.org/1';

export const listenBrainzProvider = {
  id: 'listenbrainz',
  isConfigured: () => true,

  async fetchRecordingMbidsByTag(tag = 'hip-hop', { count = 10, popBegin = 0, popEnd = 100 } = {}) {
    const clean = String(tag || '').trim();
    if (!clean) return [];
    const safeCount = Math.min(25, Math.max(1, Number(count) || 10));
    const url = `${LB_BASE}/lb-radio/tags?tag=${encodeURIComponent(clean)}&pop_begin=${popBegin}&pop_end=${popEnd}&count=${safeCount}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    if (!Array.isArray(data)) return [];
    return data
      .filter((item) => item?.recording_mbid)
      .map((item) => ({
        provider: 'listenbrainz',
        recordingMbid: String(item.recording_mbid),
        percent: Number(item.percent) || 0,
        tagCount: Number(item.tag_count) || 0,
        source: String(item.source || 'recording'),
        playbackType: 'unavailable',
      }));
  },
};
