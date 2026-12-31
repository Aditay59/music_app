const ADJECTIVES = [
  'Neon', 'Cosmic', 'Velvet', 'Midnight', 'Lunar', 'Solar', 'LoFi', 'Sonic',
  'Electric', 'Golden', 'Retro', 'Stereo', 'Vapor', 'Hyper', 'Groovy', 'Chill',
  'Prism', 'Echo', 'Nova', 'Cloud', 'Pixel', 'Smooth', 'Dreamy', 'Turbo',
];

const NOUNS = [
  'Vinyl', 'Synth', 'Beat', 'Bass', 'Groove', 'Loop', 'Pulse', 'Echo',
  'Wave', 'Drift', 'Cadence', 'Rhythm', 'Chord', 'Remix', 'Vibe', 'Orbit',
  'Mixtape', 'Track', 'Cassette', 'DJ', 'Tempo', 'Melody', 'Spark', 'Fox',
];

export function generateFunkyName() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${adj}${noun}`;
}

export function getOrCreateUserName() {
  const existing = (localStorage.getItem('vs_user_name') || '').trim();
  if (existing && existing !== 'Listener') return existing;
  const generated = generateFunkyName();
  localStorage.setItem('vs_user_name', generated);
  return generated;
}
