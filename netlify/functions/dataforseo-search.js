// Optional serverless DataForSEO YouTube SERP Live API adapter.
// Pay-as-you-go: $0.60/1k (Standard) to $2.00/1k (Live ~6s), $50 min deposit (never expires).
// Set DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD strictly server-side (Netlify env vars or local .env).

function parseDurationToSec(lenStr) {
  if (!lenStr) return 0;
  const parts = String(lenStr).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export async function handler(event) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=86400',
  };

  const login = process.env.DATAFORSEO_LOGIN || '';
  const password = process.env.DATAFORSEO_PASSWORD || '';
  if (!login || !password) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ configured: false, candidates: [] }),
    };
  }

  const q = String(event.queryStringParameters?.q || '').trim();
  if (!q || q.length < 2) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Missing query parameter q', candidates: [] }),
    };
  }

  try {
    const auth = Buffer.from(`${login}:${password}`).toString('base64');
    const res = await fetch('https://api.dataforseo.com/v3/serp/youtube/organic/live/advanced', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        {
          keyword: q,
          location_name: 'India',
          language_name: 'English',
          depth: 10,
        },
      ]),
    });

    if (!res.ok) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ configured: true, status: res.status, candidates: [] }),
      };
    }

    const data = await res.json();
    const items = data?.tasks?.[0]?.result?.[0]?.items || [];
    const candidates = items
      .filter((it) => it?.type === 'youtube_video' && it?.video_id)
      .map((it) => {
        const durationSec = Number(it.duration_time_seconds) || parseDurationToSec(it.duration_time);
        if ((durationSec > 0 && durationSec < 65) || durationSec > 1200) return null;
        return {
          videoId: String(it.video_id),
          title: String(it.title || 'Untitled'),
          channelTitle: String(it.channel_name || 'YouTube'),
          thumbnail: it.thumbnail_url || `https://i.ytimg.com/vi/${it.video_id}/hqdefault.jpg`,
          durationSec,
        };
      })
      .filter(Boolean)
      .slice(0, 10);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ configured: true, candidates }),
    };
  } catch (err) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ configured: true, error: err.message, candidates: [] }),
    };
  }
}
