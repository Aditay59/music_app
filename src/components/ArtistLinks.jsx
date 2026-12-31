import { Fragment } from 'react';
import { useNavigate } from 'react-router-dom';

const NON_LINK_ARTISTS = new Set(['local file', 'unknown artist', 'youtube']);

/**
 * Splits a track's artist array into individual searchable artist names.
 * Handles combined strings like "Cheema Y & Gur Sidhu", "A, B & C", "Artist feat. Guest", "Artist x Guest".
 */
export function splitArtistNames(rawArtists = []) {
  const names = [];
  const seen = new Set();

  for (const entry of rawArtists || []) {
    const raw = typeof entry === 'string' ? entry : entry?.name || '';
    if (!raw) continue;
    const parts = raw
      .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bwith\b|\bx\b|\b×\b)\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const part of parts) {
      const key = part.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(part);
    }
  }

  return names;
}

const ArtistLinks = ({ artists = [], className = '', separator = ', ', onBeforeNavigate }) => {
  const navigate = useNavigate();
  const names = splitArtistNames(artists);

  if (!names.length) {
    return <p className={className}>Unknown Artist</p>;
  }

  return (
    <div className={`${className} artist-links-line`}>
      {names.map((name, idx) => {
        const clickable = !NON_LINK_ARTISTS.has(name.toLowerCase());
        return (
          <Fragment key={`${name}-${idx}`}>
            {idx > 0 && <span className="artist-sep">{separator}</span>}
            {clickable ? (
              <button
                type="button"
                className="artist-link-btn inline"
                onClick={(e) => {
                  e.stopPropagation();
                  onBeforeNavigate?.();
                  navigate('/search', { state: { q: name } });
                }}
                title={`View popular songs by ${name}`}
              >
                {name}
              </button>
            ) : (
              <span className="artist-static-name">{name}</span>
            )}
          </Fragment>
        );
      })}
    </div>
  );
};

export default ArtistLinks;
