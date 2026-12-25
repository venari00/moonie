// Share pending requests and cached answers across icons for the same host. If the bridge is unavailable, try
// the direct icon URL and retry later. A null bridge result selects the letter tile.
import { useEffect, useState } from "react";

const answers = new Map(), waiting = new Map(), retries = new Map(), listeners = new Map();
const RETRY_MS = [10000, 30000, 120000, 600000];
const direct = host => `https://icons.duckduckgo.com/ip3/${host}.ico`;

export function siteIconAnswer(host) {
  return answers.get(host);
}
function bridge() {
  return typeof window !== "undefined" ? window.electron?.newTab?.siteIcon : null;
}
function ask(host) {
  const resolve = bridge();
  if (typeof resolve !== "function") return Promise.resolve({ src: direct(host), remote: true });
  return Promise.resolve(resolve(host)).then(
    icon => typeof icon === "string" ? { src: icon } : icon === null ? { src: "" } : { src: direct(host), remote: true },
    () => ({ src: direct(host), remote: true }));
}
function settle(host, answer) {
  if (answer.remote) {
    const tries = retries.get(host)?.tries || 0;
    if (tries < RETRY_MS.length && !retries.get(host)?.timer) {
      const timer = setTimeout(() => {
        retries.set(host, { tries: tries + 1, timer: null });
        if (listeners.get(host)?.size) request(host);
      }, RETRY_MS[tries]);
      retries.set(host, { tries, timer });
    }
  } else {
    answers.set(host, answer);
    retries.delete(host);
  }
  for (const listener of listeners.get(host) || []) listener(answer);
}
function request(host) {
  if (!waiting.has(host)) waiting.set(host, ask(host).then(answer => {
    waiting.delete(host);
    settle(host, answer);
    return answer;
  }));
  return waiting.get(host);
}
// An empty src selects the letter tile. Undefined means the first answer is still pending.
export function useSiteIcon(host, enabled = true) {
  const [answer, setAnswer] = useState(null);
  useEffect(() => {
    if (!host || !enabled || answers.has(host)) return;
    const listener = value => setAnswer({ host, value });
    if (!listeners.has(host)) listeners.set(host, new Set());
    listeners.get(host).add(listener);
    if (retries.get(host)?.timer && answer?.host !== host) setAnswer({ host, value: { src: direct(host), remote: true } });
    else request(host);
    return () => {
      const set = listeners.get(host);
      set?.delete(listener);
      if (set && !set.size) listeners.delete(host);
    };
  }, [host, enabled]);
  if (!host || !enabled) return undefined;
  if (typeof bridge() !== "function") return { src: direct(host), remote: true };
  return answers.get(host) || (answer?.host === host ? answer.value : undefined);
}
