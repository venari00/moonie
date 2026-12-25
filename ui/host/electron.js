// Map the dock's ipcRenderer calls to the Rust host through WebView2.
import {createLyrics} from './lyrics.js';

const channel = window.chrome.webview;
const listeners = new Map(), waiting = new Map();
let serial = 0;

export function emit(name, data) {
  for (const listener of listeners.get(name) || []) listener({}, data);
}
channel.addEventListener('message', ({data}) => {
  if (data.reply) {
    waiting.get(data.reply)?.(data.data);
    waiting.delete(data.reply);
  } else emit(data.event, data.data);
});
const ask = (name, ...args) => new Promise(resolve => {
  waiting.set(++serial, resolve);
  channel.postMessage({invoke: name, id: serial, args});
});
const lyrics = createLyrics(ask);
export const ipcRenderer = {
  on(name, listener) {
    if (!listeners.has(name)) listeners.set(name, []);
    listeners.get(name).push(listener);
  },
  send: (name, data) => channel.postMessage({send: name, data}),
  invoke: (name, ...args) => name === 'now-playing-lyrics' ? lyrics(args[0]) : ask(name, ...args),
};
export const contextBridge = {
  exposeInMainWorld: (name, value) => { window[name] = value; },
};
