// Apply these substitutions before bundling. String targets must occur once; regular expressions must match.

// Use the native host's eligibility flag instead of limiting lyrics to the Spotify web player.
const lyricHost = ["source.sourceHost===SPOTIFY_HOST", 'source.lyrics===true'];

export const adaptations = {
  // Disable each controller's standalone startup; the host initializes both.
  'src/main/mediaDock/preload.js': [
    [/if\(typeof window!=='undefined'\)\{const \{ipcRenderer\}.*?\}else module/s, 'module'],
  ],
  'src/ipc/dictation/desktopDockPreload.js': [
    [/if\(typeof window!=='undefined'\)\{const \{ipcRenderer\}.*?\}else module/s, 'module'],
  ],
  'src/main/desktopDock/preload.js': [
    ["np.sourceHost==='open.spotify.com'", 'np.lyrics===true'],
    // The native frame extends past the screen. Allow a hit on the moving body even while the pointer stays
    // still.
    ["if(part==='mark'||contains(mark,x,y,", "if(part==='mark'||window.moonie.body(mark,x,y)||contains(mark,x,y,"],
    // Keep the hover buttons' hit margin from stealing clicks on the lower body.
    ["if(part==='tools'||part==='card')return part;", "if(part==='tools'&&!window.moonie.above(mark,x,y)||part==='card')return part;"],
    // Treat a right-click on the hover buttons like a right-click on the character.
    ["if(point==='mark'&&!e.composedPath().includes(mark)){\n   secondary(e);", "if((point==='mark'||point==='tools')&&!e.composedPath().includes(mark)){\n   secondary(e);"],
    // Position the page inside the existing native window.
    ["const origin=l=>l?[l.side==='right'?(l.lead||0)+46:l.width-l.gutter,l.height-(l.below||0)]:null;", 'const origin=l=>l?[0,0]:null;'],
    ["html.style.setProperty('--frame-width',next.layout.width+'px');", "html.style.setProperty('--frame-width','100vw');for(const [k,v] of [['x',next.layout.at.x],['y',next.layout.at.y],['w',next.layout.width],['h',next.layout.height]])html.style.setProperty('--at-'+k,v+'px');"],
    ["html.style.setProperty('--frame-height',next.layout.height+'px');", "html.style.setProperty('--frame-height','100vh');"],
    ['source:enabled.media?media.nowPlaying:null,', 'source:window.moonie.known(enabled.media?media.nowPlaying:null,preferences.genreLookup===true),'],
    ['const above=next.layout.height-(next.layout.below||0);', 'const above=next.layout.seat??next.layout.height-(next.layout.below||0);'],
    // Report hit testing immediately after an epoch change so empty space passes clicks through.
    ["if(reset){hover=false;interactive=false;point='';drag=false;pressedMark=false;}", "if(reset){hover=null;interactive=null;point='';drag=false;pressedMark=false;}"],
    // Recover from a missed button-up when the next mouse move reports no buttons.
    ["document.addEventListener('mousemove',e=>{cursor={x:e.clientX,y:e.clientY};aim(true);});", "document.addEventListener('mousemove',e=>{if(drag&&!e.buttons)drag=false;cursor={x:e.clientX,y:e.clientY};aim(true);});"],
  ],
  'src/renderer/browser/fullscreen/lyrics/useLyrics.js': [lyricHost],
  'src/renderer/desktopDock/start.js': [
    ["next.source?.sourceHost==='open.spotify.com'", 'next.source?.lyrics===true'],
    // Leave Settings available when media controls are off, but hide it during dictation.
    ["card=byId('card-toggle');", "card=byId('card-toggle'),gear=byId('settings-toggle');"],
    ["tools.hidden=!permitted||(!p.companion&&!p.widget)||", 'card.hidden=!permitted;\n  tools.hidden=!next.show||'],
    ["if(p.companion)label(card,", "gear.title=l.settings||'Settings';gear.setAttribute('aria-label',gear.title);\n  if(p.companion)label(card,"],
    ['card.onclick=()=>{', 'gear.onclick=()=>window.moonie.settings();\ncard.onclick=()=>{'],
    ['const onCard=presenter?.contains(x,y);', 'const onCard=presenter?.contains(x,y)||window.moonie.onCard(x,y);'],
    // Load the stylesheet before importing the lyrics view; esbuild emits it as a separate file.
    ["widgetTask=import('./NowPlaying.jsx')", "widgetTask=window.moonie.styles().then(()=>import('./NowPlaying.jsx'))"],
  ],
  // Keep successive presses visible without adding their full squash to an already compressed pose.
  'src/renderer/desktopDock/moonie/touch.mjs': [
    ['let down=-10,', 'let gap=1,down=-10,'],
    ['    down=t;\n', '    gap=t-down;down=t;\n'],
    ['  return {press,apply,', `  function quick(p,t){
    const age=t-down,k=smooth(.34,.2,gap)*smooth(.4,.2,age);
    if(!k||age<0)return p;
    const dent=smooth(0,.034,age)*smooth(.15,.055,age);
    // Bounces around the shape she holds, never flatter than one click makes her.
    const flat=Math.max(.13,Math.min(p.squash,.15));
    return {...p,squash:p.squash+k*(Math.min(p.squash-.1+.16*dent,flat)-p.squash),nod:p.nod+k*(.05*dent-.03),
      earL:p.earL+k*(.3*dent-.1),earR:p.earR+k*(.24*dent-.08),blink:Math.max(p.blink,k*dent)};
  }
  return {press,apply,quick,`],
  ],
  'src/renderer/desktopDock/moonie/performance.mjs': [
    ['return {pose,wait,action,hint,resting};', 'return {pose:reduced?pose:pressure.quick(pose,t),wait,action,hint,resting};'],
  ],
  // Jump to the first confirmed playback position instead of animating from the start of the lyrics.
  'src/renderer/browser/fullscreen/lyrics/LyricsLines.jsx': [
    ['  const computeTargetY=useCallback((key)=>{', '  const landedRef=useRef(-1e9);\n  const computeTargetY=useCallback((key)=>{'],
    ['      needsInstantJumpRef.current=false;\n', '      needsInstantJumpRef.current=false;landedRef.current=performance.now();\n'],
    ["    if(!userScrollRef.current){\n      applyTrackTransform(computeTargetY(activeTargetKey),false);", "    if(!userScrollRef.current){\n      applyTrackTransform(computeTargetY(activeTargetKey),performance.now()-landedRef.current<400);"],
  ],
  // Measure the canvas from the body, which does not fill the native window.
  'src/renderer/desktopDock/companion.js': [
    ['const rect={left:canvas.offsetLeft,top:canvas.offsetTop,', 'const box=document.body.getBoundingClientRect(),rect={left:box.left+canvas.offsetLeft,top:box.top+canvas.offsetTop,'],
  ],
  'src/renderer/desktopDock/NowPlaying.jsx': [
    ['source?.sourceHost===SPOTIFY_HOST', 'source?.lyrics===true'],
    ['visible,p.companion,p.lyrics,media,show]);', 'visible,p.companion,p.lyrics,media,show,state.playerOpen]);'],
    ['    if(visible) {\n      clearTimeout(timer);timer=0;', '    const warm=!visible&&!!(p.companion&&media&&show&&state.playerOpen&&!state.reduced&&state.source?.lyrics===true);\n    if(visible||warm) {\n      clearTimeout(timer);timer=0;'],
    ['if(!visible&&!timer)timer=setTimeout(clear,310);', 'if(!visible&&!warm&&!timer)timer=setTimeout(clear,310);'],
  ],
  // Keep the seek preview at the released position until the host handles the request.
  'src/renderer/browser/fullscreen/MediaSeek.jsx': [
    ["drag.current=null;fallback.current?.();setPreview(null);\n      if(event.type==='pointerup'&&finalRect.width)void command('seek',atX(event.clientX,finalRect));",
      "drag.current=null;fallback.current?.();\n      if(event.type!=='pointerup'||!finalRect.width){setPreview(null);return;}\n      const to=atX(event.clientX,finalRect);setPreview(to);\n      void Promise.resolve(command('seek',to)).catch(()=>{}).then(()=>{if(!drag.current)setPreview(null);});"],
  ],
  // Turn the artist label into a button without changing its layout.
  'src/renderer/browser/fullscreen/MediaWidget.jsx': [
    ['<div className="np-sub">', '<button type="button" className="np-sub np-open" title={source.source} onClick={()=>window.moonie.open()}>'],
    ['<span>{source.artist||source.source}</span></div>', '<span>{source.artist||source.source}</span></button>'],
  ],
  'src/renderer/browser/fullscreen/fullscreen.css': [
    ['url("/assets/material-icons/MaterialIcons-Regular.woff2")', 'url("./MaterialIcons-Regular.woff2")'],
  ],
};

export const dockPage = [
  [/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'">`],
  ['<script type="module" src="../../../dist/desktop-dock.js"></script>', '<link rel="stylesheet" href="./host.css"><script src="./dock.js"></script><script type="module" src="./start.js"></script>'],
  ['../../../dist/assets/material-icons/', './'],
  ['transform="translate(2)"/></svg></button>', 'transform="translate(2)"/></svg></button>\n  <button id="settings-toggle" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h7.4M17.6 7.5H20M4 16.5h2.4M12.6 16.5H20"/><circle cx="14.5" cy="7.5" r="3.1"/><circle cx="9.5" cy="16.5" r="3.1"/></svg></button>'],
];

export function apply(name, text, changes) {
  // Fresh Windows checkouts can use CRLF; adaptations match LF source.
  text = text.replaceAll('\r\n', '\n');
  for (const [from, to] of changes) {
    const count = from instanceof RegExp ? (text.match(from) ? 1 : 0) : text.split(from).length - 1;
    if (count !== 1) throw Error(`${name}: expected one match, found ${count}: ${from}`);
    text = text.replace(from, () => to);
  }
  return text;
}
