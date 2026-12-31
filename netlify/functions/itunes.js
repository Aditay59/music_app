// Serverless proxy for iTunes Search API on Netlify.
// Sets a non-iOS User-Agent so Apple returns 200 JSON instead of 301 -> musics:// on iPhones!

export async function handler(event) {
  const subpath = (event.path || '').replace(/^\/api\/itunes\/?/, '').replace(/^\/\.netlify\/functions\/itunes\/?/, '');
  const qs = event.rawQuery ? `?${event.rawQuery}` : '';
  const targetUrl = `https://itunes.apple.com/${subpath || 'search'}${qs}`;

  try {
    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'VibeStream/1.0',
        Accept: 'application/json',
      },
    });
    const body = await res.text();
    return {
      statusCode: res.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'inline',
        'Cache-Control': 'public, max-age=300',
        'Access-Control-Allow-Origin': '*',
      },
      body,
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: err?.message || 'Upstream iTunes request failed' }),
    };
  }
}
