// The native host owns HTTP requests and cached results. This module matches the response to the current
// track.
import {createLrclibClient,LyricsCooldownError} from '../companion/src/main/lyrics/client.js';
import {trackKey} from '../companion/src/main/lyrics/match.js';

const DAY = 86400000;
const empty = (status, key = '') => ({status, lines: [], plain: '', key});

export function createLyrics(invoke) {
  const client = createLrclibClient({
    // This value satisfies the client check; the native HTTP transport sends the project User-Agent.
    userAgent: 'Moonie/0',
    fetch: async url => {
      const {pathname, search} = new URL(url);
      const reply = await invoke('lyrics-http', pathname + search);
      if (!reply) throw Error('Unreachable');
      return {status: reply.status, retryAfterMs: reply.retryAfterMs, ok: reply.status >= 200 && reply.status < 300, headers: null, text: async () => reply.body};
    },
  });
  const pending = new Map();
  async function cached(key) {
    try {
      const saved = JSON.parse(await invoke('lyrics-cached', key));
      return saved?.expires > Date.now() ? saved.value : null;
    } catch { return null; }
  }
  return async input => {
    const track = await invoke('lyrics-track', {id: input.id});
    if (!track) return empty('unavailable');
    if (input.title !== track.title || input.artist !== track.artist) return empty('stale');
    const key = trackKey(track);
    if (pending.has(key)) return pending.get(key);
    const job = (async () => {
      const hit = await cached(key);
      if (hit) return {...hit, key};
      try {
        const value = await client.lookup(track);
        const expires = Date.now() + (value.status === 'notfound' ? 3 : 30) * DAY;
        void invoke('lyrics-keep', key, JSON.stringify({expires, value}));
        return {...value, key};
      } catch (error) {
        if (error instanceof LyricsCooldownError) {
          return {...empty('limited', key), retryAt: Date.now() + error.delay};
        }
        return empty('error', key);
      }
    })().finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  };
}
