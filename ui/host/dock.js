// Initialize both dock controllers with their packaged markup, grip, player skin and dictation controls.
import initializeDesktopDock from '../companion/src/main/desktopDock/preload.js';
import initializeMediaDock from '../companion/src/main/mediaDock/preload.js';
import initializeDictationDock from '../companion/src/ipc/dictation/desktopDockPreload.js';
import initializePlayerSkin from '../companion/src/main/mediaDock/skin.js';
import createGrip from '../companion/src/main/desktopDock/grip.js';
import createDetails from '../companion/src/main/desktopDock/details.js';
import templates from 'dock-templates';
import {emit, ipcRenderer} from './electron.js';
import {dressPlayer} from './player.js';
import {createCard} from './card.js';
import {createKeys} from './keys.js';
import {createGenres} from './genre.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function skin(root, ...rest) {
  const draw = initializePlayerSkin(root, ...rest), extra = dressPlayer(root, () => reduced.matches);
  return data => {
    extra.before(data);
    draw(data);
    extra.after(data);
  };
}
initializeDesktopDock(initializeMediaDock, initializeDictationDock, skin, createGrip, createDetails);

// Keep the initial press point near the 32px mark. A squeeze or hop can move the character away from the next
// click.
const BODY = {left: -56, right: 46, top: -52, bottom: 42, round: 28};
let press = {x: 0, y: 0, at: -1e9};
function body(mark, x, y) {
  const html = document.documentElement;
  if (!html.hasAttribute('data-companion') || html.hasAttribute('data-away')) return false;
  if (performance.now() - press.at < 900 && Math.hypot(x - press.x, y - press.y) < 9) return true;
  const r = mark.getBoundingClientRect(), dx = x - r.x - r.width / 2, dy = y - r.y - r.height / 2;
  const out = (v, low, high) => Math.max(low + BODY.round - v, 0, v - high + BODY.round);
  return Math.hypot(out(dx, BODY.left, BODY.right), out(dy, BODY.top, BODY.bottom)) <= BODY.round;
}

let latest = null;
ipcRenderer.on('desktop-dock-state', (_event, next) => { latest = next; });

window.moonie = {
  known: createGenres(ipcRenderer.invoke, () => latest && emit('desktop-dock-state', latest)),
  settings: () => ipcRenderer.send('open-settings'),
  open: () => ipcRenderer.send('open-player'),
  onCard: () => false,
  body,
  above(mark, x, y) {
    const r = document.getElementById('duet').getBoundingClientRect();
    return body(mark, x, y) && !(x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  },
  // Load the lyrics styles before showing the card.
  styles: () => new Promise((resolve, reject) => {
    const link = Object.assign(document.createElement('link'), {rel: 'stylesheet', href: './start.css', onload: resolve, onerror: reject});
    document.head.append(link);
  }),
};
window.addEventListener('DOMContentLoaded', () => {
  const card = createCard(ipcRenderer.send), keys = createKeys(ipcRenderer.send);
  window.moonie.onCard = card.contains;
  ipcRenderer.on('desktop-dock-state', (_event, next) => { card.render(next); keys.render(next); });
  document.addEventListener('pointerdown', event => {
    if (document.documentElement.dataset.point === 'mark') press = {x: event.clientX, y: event.clientY, at: performance.now()};
  }, true);
  emit('desktop-dock-templates', templates);
  // Wait until both docks are ready before drawing the initial state.
  ipcRenderer.send('dock-ready');
});
