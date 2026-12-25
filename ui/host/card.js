// The native host stores settings. This card displays their current values and sends changes back to it.
import {createReveal} from './reveal.js';

const make = (tag, properties = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
};
const PROVIDERS = [['local', ''], ['openai', 'OpenAI'], ['deepgram', 'Deepgram']];

export function createCard(send) {
  let state = null, layout = null, reveal, words = {};
  const configure = change => send('configure', change);
  const close = () => send('close-settings');

  function toggle(name) {
    const button = make('button', {type: 'button', className: 'switch', role: 'switch', id: 'set-' + name}, make('i'));
    const label = make('label', {htmlFor: button.id});
    button.onclick = () => configure({[name]: button.getAttribute('aria-checked') !== 'true'});
    return {row: make('div', {className: 'row'}, label, button), render() {
      label.textContent = words[name];
      button.setAttribute('aria-checked', String(state[name]));
    }};
  }
  const fold = (...children) => {
    const inner = make('div', {className: 'sub'}, ...children), node = make('div', {className: 'fold'}, inner);
    return {node, open(value) { node.toggleAttribute('data-open', value); inner.inert = !value; }};
  };
  const media = toggle('media'), genres = toggle('genreLookup'), interactions = toggle('interactions'), dictation = toggle('dictation');
  const genreNotice = make('p', {className: 'genre-notice'});
  const music = fold(genres.row, genreNotice);

  const sassiness = make('input', {type: 'range', min: 0, max: 100, step: 1, id: 'set-sassiness'});
  const sassyLabel = make('label', {htmlFor: sassiness.id}), sassyValue = make('output');
  const paint = () => {
    sassiness.style.setProperty('--fill', sassiness.value + '%');
    sassyValue.textContent = sassiness.value + '%';
  };
  let sliding = false;
  sassiness.oninput = () => { sliding = true; paint(); };
  sassiness.onchange = () => { sliding = false; configure({sassiness: sassiness.valueAsNumber}); };
  const sassy = fold(make('div', {className: 'line'}, sassyLabel, sassyValue), sassiness);

  const choices = PROVIDERS.map(([value, name]) => {
    const button = make('button', {type: 'button', role: 'radio', textContent: name});
    button.onclick = () => { key.value = ''; configure({provider: value}); };
    return {value, button};
  });
  const group = make('div', {className: 'choice', role: 'radiogroup'}, ...choices.map(c => c.button));
  group.onkeydown = event => {
    const step = {ArrowRight: 1, ArrowLeft: -1}[event.key];
    if (!step) return;
    const free = choices.filter(c => !c.button.disabled), at = free.findIndex(c => c.value === state.provider);
    const next = free[(at + step + free.length) % free.length];
    next.button.focus();
    next.button.click();
  };
  const key = make('input', {type: 'password', className: 'key', autocomplete: 'off', spellcheck: false, maxLength: 1024});
  const forget = make('button', {type: 'button', className: 'forget', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>'});
  const wrong = make('p', {className: 'wrong', role: 'status'});
  const submit = () => {
    if (!key.value.trim()) return;
    configure({key: key.value});
    key.value = '';
  };
  key.onkeydown = event => { if (event.key === 'Enter') submit(); };
  key.onblur = submit;
  forget.onclick = () => configure({key: ''});
  const keyed = make('div', {className: 'keyed'}, key, forget);
  const keysLabel = make('span'), taken = make('em'), keys = make('button', {type: 'button', className: 'keys'});
  const listen = on => { if (!!state.listening !== on) configure({listening: on}); };
  keys.onclick = () => { keys.focus(); listen(!state.listening); };
  keys.onblur = () => listen(false);
  keys.onkeydown = event => {
    if (!state.listening) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') return listen(false);
    if (!event.repeat) configure({shortcut: {ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, win: event.metaKey, key: event.keyCode}});
  };
  const shortcut = make('div', {className: 'line short'}, keysLabel, taken, keys);
  const voice = fold(group, keyed, wrong, shortcut);

  const grab = make('button', {type: 'button', className: 'grab', onclick: close});
  const glass = make('div', {className: 'card-glass'}, grab, media.row, music.node, interactions.row, sassy.node, dictation.row, voice.node);
  const layer = make('div', {id: 'card'}, glass);
  layer.setAttribute('role', 'dialog');
  layer.inert = true;
  layer.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
  layer.addEventListener('contextmenu', event => {
    event.preventDefault();
    event.stopPropagation();
    if (event.target !== key) close();
  });
  document.getElementById('presenter').after(layer);

  return {
    contains: (x, y) => layer.hasAttribute('data-show') && x >= 0 && y >= 0 && !!document.elementFromPoint(x, y)?.closest('#card'),
    render(next) {
      const opened = next.card.open && !state?.open;
      state = next.card;
      layout = next.layout;
      words = state.words;
      // Match the width calculated by the lyrics card.
      const span = layout.railWidth + layout.gutter;
      const screen = Math.min(1440, Math.max(1250, layout.workWidth), Math.floor((span - (span <= 455 ? 26 : 102)) / .245));
      layer.style.setProperty('--card', screen * .245 + 'px');
      layer.style.setProperty('--unit', screen / 100 + 'px');
      layer.setAttribute('aria-label', words.settings);
      grab.setAttribute('aria-label', words.settings);
      for (const part of [media, genres, interactions, dictation]) part.render();
      genreNotice.textContent = words.genreNotice;
      music.open(state.media);
      sassyLabel.textContent = words.sassiness;
      if (!sliding) { sassiness.value = state.sassiness; paint(); }
      sassy.open(state.interactions);
      choices[0].button.textContent = words.local;
      for (const {value, button} of choices) {
        const on = value === state.provider;
        button.setAttribute('aria-checked', String(on));
        button.tabIndex = on ? 0 : -1;
        button.disabled = value === 'local' && !state.local;
      }
      group.setAttribute('aria-label', words.dictation);
      keyed.hidden = state.provider === 'local';
      key.placeholder = state.saved ? '•'.repeat(24) : words.key;
      key.setAttribute('aria-label', words.key);
      forget.hidden = !state.saved;
      forget.title = '';
      wrong.textContent = state.refused ? words.refused : '';
      keysLabel.textContent = words.shortcut;
      keys.textContent = state.listening ? '…' : state.shortcut;
      keys.setAttribute('aria-label', words.shortcut + ' ' + state.shortcut);
      keys.toggleAttribute('data-listening', state.listening);
      taken.textContent = state.taken ? words.taken : '';
      voice.open(state.dictation);
      layer.inert = !state.open;
      document.documentElement.toggleAttribute('data-card', state.open);
      const gear = document.getElementById('settings-toggle');
      gear?.setAttribute('aria-pressed', String(state.open));
      if (state.open && !reveal) reveal = createReveal(layer, () => window.desktopDock.recheck());
      reveal?.show(state.open, document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (opened) grab.focus({preventScroll: true, focusVisible: false});
    },
  };
}
