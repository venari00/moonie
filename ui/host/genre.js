// Look up genre through the native host, which checks track eligibility and caches results.
import {artistsMatch, normalizeTitle, primaryArtist, trackKey} from '../companion/src/main/lyrics/match.js';

const DAY = 86400000, SETTLE = 3000;
// These categories describe a recording's purpose, not its musical style.
const VAGUE = /soundtrack|karaoke|holiday|christmas|fitness|children|compilation|^music$/i;

/** The genre most records of this song have, or of its artist when `loose`. */
export function pickGenre(rows, {title, artist, loose}) {
  const songs = (Array.isArray(rows) ? rows : []).filter(row => row?.kind === 'song' && typeof row.primaryGenreName === 'string' &&
    row.primaryGenreName.length < 60 && !VAGUE.test(row.primaryGenreName));
  const wanted = normalizeTitle(title), by = primaryArtist(artist);
  let fitting = songs.filter(row => normalizeTitle(row.trackName) === wanted && artistsMatch(row.artistName, artist));
  if (!fitting.length && loose) fitting = songs.filter(row => primaryArtist(row.artistName) === by);
  const votes = new Map();
  for (const {primaryGenreName: name} of fitting) votes.set(name, (votes.get(name) || 0) + 1);
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

/** `known(source)` adds the genre to the song on screen; `changed` runs when one arrives. */
export function createGenres(ask, changed) {
  const found = new Map();
  let waiting = '', timer = 0, revision = 0;
  function cancel() {
    clearTimeout(timer);
    waiting = '';
    revision++;
  }
  async function look(source, name, current) {
    const active = () => revision === current;
    if (!active()) return;
    const track = await ask('genre-track', {id: source.id});
    // Ignore replies after a track change or when lookup is disabled.
    if (!active() || !track || track.title !== source.title || track.artist !== source.artist) return;
    const key = trackKey(track);
    let genre;
    try {
      const saved = JSON.parse(await ask('genre-cached', key));
      if (saved?.expires > Date.now()) genre = String(saved.genre);
    } catch {}
    if (!active()) return;
    if (genre === undefined) {
      const term = encodeURIComponent(primaryArtist(track.artist) + ' ' + normalizeTitle(track.title));
      const reply = await ask('genre-http', '/search?media=music&entity=song&limit=15&country=US&term=' + term);
      if (!active() || reply?.status !== 200) return;
      try { genre = pickGenre(JSON.parse(reply.body).results, track); } catch { return; }
      void ask('genre-keep', key, JSON.stringify({expires: Date.now() + (genre ? 365 : 14) * DAY, genre}));
    }
    if (!active()) return;
    if (found.size > 200) found.clear();
    found.set(name, genre);
    if (genre) changed();
  }
  return function known(source, enabled = false) {
    if (!enabled || !source) {
      cancel();
      found.clear();
      if (source) delete source.genre;
      return source;
    }
    const name = JSON.stringify([source.id, source.title, source.artist]);
    if (found.has(name)) {
      if (waiting !== name) cancel();
      // Preserve the media sample identity while its position is counted.
      source.genre = found.get(name);
      return source;
    }
    if (!source.playing) {
      if (waiting) cancel();
    } else if (waiting !== name) {
      cancel();
      waiting = name;
      const current = revision;
      // Delay lookup until the track has played long enough to rule out a quick skip.
      timer = setTimeout(() => look(source, name, current).catch(() => {}), SETTLE);
    }
    return source;
  };
}
