export function artworkUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return value;
  return '/api/tunebox/artwork?url=' + encodeURIComponent(value.replace(/^http:/i, 'https:'));
}

export function playbackUrl(track) {
  if (!track?.preview_url) return null;
  if (track.source === 'local' || track.preview_url.startsWith('/api/')) return track.preview_url;
  if (track.source === 'itunes' || track.source === 'audius') {
    const id = String(track.id).replace(/^(it_|au_)/, '');
    return `/api/tunebox-media/${track.source}/${encodeURIComponent(id)}/stream?mode=proxy`;
  }
  return '/api/tunebox/spotify-preview?url=' + encodeURIComponent(track.preview_url);
}
