// Media shortcuts apply while the dock has keyboard focus. Space or K toggles playback; Left/J and Right/L
// seek; Up and Down adjust volume. Shift+P/N and Ctrl+Left/Right change tracks.
export function action({code, ctrlKey, shiftKey, altKey, metaKey}) {
  if (altKey || metaKey) return '';
  if (ctrlKey) return shiftKey ? '' : {ArrowLeft: 'previous', ArrowRight: 'next'}[code] || '';
  if (shiftKey) return {KeyP: 'previous', KeyN: 'next'}[code] || '';
  return {Space: 'toggle', KeyK: 'toggle', ArrowLeft: 'backward', KeyJ: 'backward', ArrowRight: 'forward', KeyL: 'forward', ArrowUp: 'louder', ArrowDown: 'quieter'}[code] || '';
}

export function createKeys(send) {
  let state = null, tabbed = false, level = {};
  const active = () => state?.mode === 'media' && state.expanded && !state.card?.open && state.media.current;
  const inside = event => event.composedPath().some(node => node.id === 'media' || node.id === 'presenter');
  const leaves = event => event.composedPath().some(node => node.classList?.contains('np-open'));
  addEventListener('pointerdown', event => {
    tabbed = false;
    if (active() && inside(event) && !leaves(event)) send('listen');
  }, true);
  addEventListener('click', event => {
    if (tabbed || !inside(event)) return;
    let focused = document.activeElement;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    if (focused !== document.body) focused?.blur();
  });
  for (const type of ['keydown', 'keyup']) addEventListener(type, event => {
    if (event.key === 'Tab') tabbed = true;
    const wanted = active() && action(event);
    // Preserve native Space activation for keyboard-focused buttons.
    if (!wanted || tabbed && (event.code === 'Space' || event.code.startsWith('Arrow') && !event.ctrlKey)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (type !== 'keydown' || event.repeat && !['backward', 'forward', 'louder', 'quieter'].includes(wanted)) return;
    const {id, volume, capabilities} = state.media.current;
    if (wanted === 'louder' || wanted === 'quieter') {
      if (!capabilities.includes('volume')) return;
      // During key repeat, advance from the last requested value instead of an older host sample.
      if (level.id !== id || performance.now() - level.at > 1500) level = {id, value: volume};
      level.value = Math.min(1, Math.max(0, Math.round((level.value + (wanted === 'louder' ? .05 : -.05)) * 100) / 100));
      level.at = performance.now();
      send('media-dock-action', {id, action: 'volume', value: level.value});
    } else send('media-dock-action', {id, action: wanted});
  }, true);
  return {render(next) { state = next; }};
}
