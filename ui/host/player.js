const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6M10 3.5l-.6 6L6.5 13h11l-2.9-3.5-.6-6M12 13v7.5"/></svg>';
const STYLE = `
.fill,#pin{display:none}
:host([data-player]) .meta{display:flex;flex-wrap:wrap;align-items:center;column-gap:4px}
:host([data-player]) .title{flex:0 0 100%;min-width:0}
:host([data-player]) #source{flex:0 1 auto;min-width:0;max-width:calc(100% - 24px)}
:host([data-player]) #dock.empty #source{max-width:100%}
:host([data-player]) #pin{
  display:grid;place-items:center;width:20px;height:20px;margin:0;padding:0;border-radius:50%;
  color:var(--secondary);transition:transform .21s var(--spring),color .18s,background .18s;
}
:host([data-player]) #panel #pin svg{
  width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;
  transform:rotate(35deg) scale(.92);transition:transform .4s var(--spring);
}
:host([data-player]) #pin:hover{color:#fff;background:#ffffff16}
:host([data-player]) #pin[data-on]{color:var(--assistant-icon-color,#e792bd)}
:host([data-player]) #panel #pin[data-on] svg{transform:none;fill:color-mix(in srgb,currentColor 35%,transparent)}
:host([data-player]) #pin:active{transform:scale(.91)}
:host([data-player]) #dock.empty #pin{display:none}
:host([data-player]) .fill[data-on]{
  position:absolute;inset:0;display:block;width:100%;height:100%;opacity:.51;z-index:-2;pointer-events:none;
}
:host([data-player]) #panel[data-filling] .sleeve{transition:none}
:host([data-player]) #panel[data-filling] :is(.sleeve,.fill){
  --edge:linear-gradient(90deg,#000 0 45%,transparent 55%);
  mask:var(--edge) 100% 0/220% 100% no-repeat,linear-gradient(100deg,#000,#0008 46%,#0001);mask-composite:intersect;
}
:host([data-player]) #panel[data-filling] .fill{--edge:linear-gradient(90deg,transparent 0 45%,#000 55%)}
`;
const FILL_MS = 560;

export function dressPlayer(root, reduced) {
  const document = root.ownerDocument, panel = root.getElementById('panel');
  const sleeve = panel.querySelector('.sleeve'), source = root.getElementById('source');
  root.append(Object.assign(document.createElement('style'), {textContent: STYLE}));

  const pin = document.createElement('button');
  pin.id = 'pin';
  pin.type = 'button';
  pin.innerHTML = PIN;
  source.after(pin);
  let playing = null, shown = null;
  pin.onclick = () => playing && window.electron.nowPlayingPin(!playing.pinned, {id: playing.id, generation: playing.generation});

  const leaving = Object.assign(document.createElement('canvas'), {width: sleeve.width, height: sleeve.height, className: 'fill'});
  leaving.setAttribute('aria-hidden', 'true');
  sleeve.after(leaving);
  let running = null, wait = 0;
  const ready = new MutationObserver(() => { if (wait && sleeve.hasAttribute('data-ready')) run(); });
  ready.observe(sleeve, {attributes: true, attributeFilter: ['data-ready']});
  function finish() {
    clearTimeout(wait);
    wait = 0;
    for (const animation of running || []) animation.cancel();
    running = null;
    leaving.removeAttribute('data-on');
    panel.removeAttribute('data-filling');
  }
  function begin() {
    finish();
    const context = leaving.getContext('2d', {willReadFrequently: true});
    context.clearRect(0, 0, leaving.width, leaving.height);
    if (sleeve.hasAttribute('data-ready')) context.drawImage(sleeve, 0, 0);
    leaving.setAttribute('data-on', '');
    panel.setAttribute('data-filling', '');
    wait = setTimeout(run, 300);
  }
  function run() {
    clearTimeout(wait);
    wait = 0;
    const move = {maskPosition: ['100% 0,0 0', '0% 0,0 0']};
    const timing = {duration: FILL_MS, easing: 'cubic-bezier(.5,.05,.2,1)', fill: 'forwards'};
    running = [sleeve.animate(move, timing), leaving.animate(move, timing)];
    running[0].onfinish = finish;
  }
  // Interpolate position between host corrections. Update the readout and progress once per second.
  const seek = root.getElementById('seek');
  let clock = 0, from = 0, since = 0;
  function tick() {
    const position = from + (performance.now() - since) / 1000;
    if (!seek.matches(':active')) {
      seek.value = position;
      seek.oninput();
    }
    clock = setTimeout(tick, 1020 - position % 1 * 1000);
  }
  // Resume the clock at the seek target instead of the previous sample.
  seek.addEventListener('change', () => {
    if (!clock) return;
    clearTimeout(clock);
    from = Number(seek.value);
    since = performance.now();
    clock = setTimeout(tick, 1020 - from % 1 * 1000);
  });
  function startClock(data) {
    clearTimeout(clock);
    clock = 0;
    const current = data.current;
    if (!data.expanded || data.lyrics?.open || !current?.playing || !(current.duration > 0)) return;
    from = current.position;
    since = performance.now();
    clock = setTimeout(tick, 1020 - from % 1 * 1000);
  }
  return {
    before(data) {
      const next = data.current?.id || null;
      if (shown && next && next !== shown && data.expanded && !reduced() && data.motion !== 'reduced') begin();
      else if (!data.expanded && (running || wait)) finish();
      shown = next;
    },
    after(data) {
      playing = data.nowPlaying || null;
      startClock(data);
      const on = playing?.pinned === true;
      pin.toggleAttribute('data-on', on);
      pin.setAttribute('aria-pressed', String(on));
      pin.title = data.labels?.keep || '';
      pin.setAttribute('aria-label', pin.title);
      pin.tabIndex = data.expanded ? 0 : -1;
      if (wait && !data.current?.artwork) run();
    },
  };
}
