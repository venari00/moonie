// Run the reveal spring on the compositor so building the card cannot stall its first frames.
const STEP = 1 / 160;

export function createReveal(element, recheck, small = false) {
  let visible = false, reduced = false, animation = null, path = null, timer = 0;
  let progress = 0, speed = 0;
  const look = p => ({
    opacity: Math.max(0, Math.min(1, p * (small ? 1.36 : 1.53))),
    transform: `scale(${(1 - (1 - p) * (small ? .22 : .54)).toFixed(5)})`,
  });
  function mark(shown) {
    if (shown === element.hasAttribute('data-show')) return false;
    element.toggleAttribute('data-show', shown);
    recheck();
    return true;
  }
  function rest() {
    clearTimeout(timer);
    animation?.cancel();
    animation = path = null;
    progress = Number(visible);
    speed = 0;
    element.style.opacity = look(progress).opacity;
    element.style.transform = visible ? 'none' : look(progress).transform;
    element.style.willChange = '';
    if (!mark(visible)) recheck();
  }
  function play() {
    if (path) {
      // Preserve velocity when the spring reverses.
      const at = Math.min(path.length - 1, Math.round((animation.currentTime || 0) / 1000 / STEP));
      [progress, speed] = path[at];
    }
    const target = Number(visible), frequency = visible ? (small ? 23 : 17) : 29, drag = frequency * (visible ? 1.65 : 1.82);
    const next = [[progress, speed]];
    let p = progress, v = speed;
    while (next.length < 320 && (Math.abs(target - p) >= .0009 || Math.abs(v) >= .03)) {
      v += STEP * (frequency * frequency * (target - p) - drag * v);
      p += v * STEP;
      next.push([p, v]);
    }
    const old = animation;
    path = next;
    element.style.willChange = 'opacity, transform';
    animation = element.animate(path.filter((_, i) => i % 2 === 0 || i === path.length - 1).map(([p]) => look(p)),
      {duration: Math.max(1, (path.length - 1) * STEP * 1000), fill: 'both'});
    old?.cancel();
    animation.onfinish = rest;
    const turn = Math.max(0, path.findIndex(([p]) => look(p).opacity > .23 === visible));
    const mine = animation;
    clearTimeout(timer);
    mine.ready.then(() => {
      if (mine === animation) timer = setTimeout(() => mark(visible), turn * STEP * 1000);
    }, () => {});
  }
  // Prime the hidden layer before the first open.
  if (!small) element.animate([{opacity: .002, transform: 'none'}, {opacity: .002, transform: 'none'}], 220);
  return {
    show(next, instant) {
      const change = next !== visible;
      visible = next;
      if (instant) {
        if (change || !reduced) rest();
      } else if (change) play();
      reduced = instant;
    },
    dispose() {
      clearTimeout(timer);
      animation?.cancel();
      animation = path = null;
      element.removeAttribute('data-show');
      for (const name of ['will-change', 'opacity', 'transform']) element.style.removeProperty(name);
    },
  };
}
