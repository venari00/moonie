'use strict';
// The host supplies the two dock controllers and their packaged markup.
function initializeDesktopDock(initializeMediaDock,initializeDictationDock,initializePlayerSkin,createGrip,createDetails){
const {ipcRenderer,contextBridge}=require('electron');
let state,companion,notify,recheck,togglePlayer;
contextBridge.exposeInMainWorld('electron',{
 nowPlayingAction:data=>ipcRenderer.invoke('now-playing-action',data),
 openNowPlayingSources:anchor=>ipcRenderer.invoke('now-playing-sources',anchor),
 nowPlayingPin:(pinned,identity)=>ipcRenderer.invoke('now-playing-pin',pinned,identity),
 lyricsLookup:data=>ipcRenderer.invoke('now-playing-lyrics',data),
 newTab:{siteIcon:host=>ipcRenderer.invoke('moonie-site-icon',host).catch(()=>null)}
});
contextBridge.exposeInMainWorld('desktopDock',{
 connect(callbacks){if(companion)return;companion=callbacks;notify?.();},
 change:patch=>ipcRenderer.invoke('moonie-set',patch),
 player:()=>togglePlayer?.(),
 recheck:()=>recheck?.()
});
window.addEventListener('DOMContentLoaded',()=>{
 const roots={},listeners={},mark=document.getElementById('mark');
 let hover=false,logoMode,interactive=false,drag=false,cursor,point='',pressedMark=false,playerSkin;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const send=(action,value)=>ipcRenderer.send('desktop-dock-action',{action,value,epoch:state?.epoch});
 let solo=false,lastTap=-Infinity,started=false;
 // Restore only a selection this dock has shown. A preference alone cannot identify the current session.
 let lyricsReady=false,sheetShown=false,sheetSource=null,retiring=false;
 function toggleLyrics(){
  // Ignore a second opening press while the compact player is swapping to the lyrics card.
  if(!state?.preferences.companion||!lyricsReady||retiring||sheetShown)return;
  ipcRenderer.invoke('moonie-set',{widget:true}).catch(()=>{});
 }
 function retireSheet(){
  if(retiring)return;
  retiring=true;
  ipcRenderer.invoke('moonie-set',{widget:false}).catch(()=>{}).finally(()=>{retiring=false;});
 }
 togglePlayer=()=>{if(state?.preferences.companion&&state.enabled.media)send('switch');};
 const details=createDetails(()=>{if(state)render(state);});
 const grip=createGrip(mark,send,value=>companion?.carry(value));
 function interrupted(){
  // Windows can revoke capture before pointer-up. Release hit testing so empty desktop space stays clickable.
  grip.cancel();
  drag=pressedMark=false;
  cursor=null;
  aim(false);
 }
 function shim(kind){return{on(channel,fn){(listeners[channel]||=[]).push(fn);},send(channel,payload){if(state?.mode!==kind)return;if(channel==='media-dock-action'&&payload.action==='hover'||channel==='dictation-dock-action'&&['enter','leave'].includes(payload))return;if(channel==='media-dock-action'&&payload.action==='expand')send('expand');else ipcRenderer.send(channel,payload);}};}
 function emit(channel,data){for(const fn of listeners[channel]||[])fn({},data);}
 ipcRenderer.on('desktop-dock-templates',(_event,templates)=>{
  for(const [kind,template]of Object.entries(templates)){
   const host=document.getElementById(kind),root=host.attachShadow({mode:'open'});root.documentElement=host;
   root.innerHTML='<style>:host{font:13px "Segoe UI",sans-serif;color:var(--text,#fff)}'+template.css+'\n#mark{display:none!important}#panel{width:calc(100% - 8px)!important;background:transparent!important;border-color:transparent!important;transition:none!important}'+template.skin+'</style>'+template.body;
   if(kind==='media')playerSkin=initializePlayerSkin(root,toggleLyrics,()=>send('fold'));
   roots[kind]=root;(kind==='media'?initializeMediaDock:initializeDictationDock)(root,shim(kind));
  }
  if(state)render(state);
 });
 const motion=()=>reduced.matches||state?.dictation?.motion==='reduced'?'reduced':'smooth';
 notify=()=>{
  if(!companion||!state)return;
  const {enabled,mode,expanded,media,layout,fullscreen}=state;
  const preferences=state.preferences.companion?{...state.preferences,widget:sheetShown}:state.preferences;
  const d=enabled.dictation?state.dictation:{};
  // The animation receives dictation state and feedback, not the transcript or recovery text. Media comes from
  // the selected session.
  companion.render({show:!!mode,media:enabled.media,preferences,layout,fullscreen,playerOpen:mode==='media'&&expanded,
   sheet:sheetShown,
   power:state.power,nest:state.nest,
   compact:solo?d.state!=='idle':expanded,dictation:d.state||'idle',feedback:d.feedback,revision:d.revision,
   reduced:motion()==='reduced',source:enabled.media?media.nowPlaying:null,
   sampledAt:media.sampledAt,sample:media.revision,language:media.language||d.language,
   labels:media.labels});
 };
 function render(next){
  const reset=state?.epoch!==next.epoch;
  // A resize can move the frame around its anchor. Offset the cached pointer by the same amount.
  const origin=l=>l?[l.side==='right'?(l.lead||0)+46:l.width-l.gutter,l.height-(l.below||0)]:null;
  const [ax,ay]=origin(next.layout),[bx,by]=origin(state?.layout)||[ax,ay];
  const dx=ax-bx,delta=ay-by;
  if(cursor){cursor.y+=delta;cursor.x+=dx;}
  const layoutChanged=!!dx||!!delta||state?.layout.width!==next.layout.width||state?.layout.height!==next.layout.height||state?.expanded!==next.expanded||state?.preferences?.companion!==next.preferences.companion;
  // A mode change can cancel a drag before pointer-up. Keep the last placement.
  if(reset||!next.preferences.companion||next.fullscreen||state?.layout.carry&&!next.layout.carry){
   if(grip.cancel(reset||!next.preferences.companion||next.fullscreen)){drag=false;pressedMark=false;point='';interactive=false;}
  }
  if(reset){hover=false;interactive=false;point='';drag=false;pressedMark=false;}
  state=next;const data=next[next.mode]||{},html=document.documentElement;
  // Hide the field while the texture decodes; keep the controls available if the renderer fails.
  solo=next.mode==='dictation'&&next.preferences.companion&&!!companion&&!html.hasAttribute('data-companion-failed');
  const previousOpen=details.visible();
  const open=details.set(solo&&!!data.state&&data.state!=='idle');
  const expanded=solo?open:next.expanded;
  html.toggleAttribute('data-solo',solo);
  document.getElementById('dictation').toggleAttribute('data-on-demand',solo);
  html.style.setProperty('--gutter',next.layout.gutter+'px');
  html.style.setProperty('--rail-width',next.layout.railWidth+'px');
  html.style.setProperty('--frame-width',next.layout.width+'px');
  html.style.setProperty('--frame-height',next.layout.height+'px');
  html.dataset.side=next.preferences.companion&&next.layout.side==='right'?'right':'left';
  const above=next.layout.height-(next.layout.below||0);
  html.style.setProperty('--seat-height',above+'px');
  html.toggleAttribute('data-low-clearance',next.preferences.companion&&above<256);
  html.style.setProperty('--below',(next.layout.below||0)+'px');
  html.style.setProperty('--lead',(next.layout.lead||0)+'px');
  html.toggleAttribute('data-drop',next.preferences.companion&&next.layout.below>0);
  html.toggleAttribute('data-carry',next.layout.carry);
  html.toggleAttribute('data-moonie-rail',next.preferences.companion);
  html.dataset.mode=next.mode||'';html.dataset.expanded=String(expanded);html.dataset.motion=motion();html.dataset.active=String(next.mode==='dictation'&&['arming','recording','processing'].includes(next.dictation.state));html.dataset.recording=String(next.mode==='dictation'&&next.dictation.state==='recording');
  for(const [key,value]of Object.entries(data.theme||{}))if(key.startsWith('--')&&typeof value==='string'&&value.length<100){if(value)html.style.setProperty(key,value);else html.style.removeProperty(key);}
  for(const kind of ['media','dictation']){const host=document.getElementById(kind);host.inert=next.mode!==kind||!expanded;}
  const m=next.media;
  const elapsed=m.current?.playing&&m.sampledAt?Math.max(0,(Date.now()-m.sampledAt)/1000):0;
  const current=elapsed?{...m.current,position:Math.min(m.current.duration||Infinity,m.current.position+elapsed)}:m.current;
  const openPlayer=next.mode==='media'&&next.expanded;
  // Delay loading the cover until the player opens. Keep decoded art for the closing transition.
  const defer=next.preferences.companion&&!openPlayer&&current?.artwork&&
   roots.media?.getElementById('artwork')?.dataset.url!==current.artwork;
  const np=m.nowPlaying;
  const eligible=next.preferences.companion&&next.enabled.media&&next.preferences.lyrics&&!!np&&!!m.current&&
   np.id===m.current.id&&np.generation===m.current.generation&&np.sourceHost==='open.spotify.com';
  lyricsReady=eligible&&openPlayer;
  // Folding both services returns to the idle dictation mark. Keep the source ID, not the lyrics view or its
  // lookup.
  const folded=next.mode==='media'&&!openPlayer||next.mode==='dictation'&&next.dictation.state==='idle';
  const keep=!retiring&&eligible&&next.preferences.widget&&
   (openPlayer?(sheetSource===null||sheetSource===np.id):folded&&sheetSource===np.id);
  if(next.preferences.companion&&next.preferences.widget&&!keep)retireSheet();
  sheetShown=keep&&openPlayer;sheetSource=keep?np.id:null;
  const sheet=sheetShown;
  if(sheet)document.getElementById('media').inert=true;
  const player={...m,current:defer?{...current,artwork:''}:current,motion:motion(),expanded:openPlayer,
   lyrics:{ready:lyricsReady,open:sheet}};
  const media=document.getElementById('media');
  media.toggleAttribute('data-player',next.preferences.companion);
  media.dataset.motion=motion();
  // Preserve player dimensions until the exit finishes, even if dictation has already taken over.
  html.toggleAttribute('data-player',next.preferences.companion&&(solo||next.mode==='media'));
  html.toggleAttribute('data-empty',!current);
  emit('media-dock-state',player);playerSkin?.(player);
  emit('dictation-dock-state',{...next.dictation,motion:motion(),visible:next.mode==='dictation',expanded:next.mode==='dictation'&&expanded});
  const primary=next.preferences.companion&&next.enabled.dictation?'dictation':next.mode;
  const child=roots[primary]?.getElementById('mark');if(child){if(logoMode!==primary){mark.innerHTML=child.innerHTML;logoMode=primary;}mark.title=next.preferences.companion?'':child.title||data.shortcut||'';mark.setAttribute('aria-label',child.getAttribute('aria-label')||'Moonie');mark.setAttribute('aria-disabled',String(child.disabled));}
  notify();
  if(reset||layoutChanged||open!==previousOpen)recheck?.();
 }
 new MutationObserver(()=>{if(state)render(state);}).observe(document.documentElement,
  {attributes:true,attributeFilter:['data-companion','data-companion-failed']});
 reduced.addEventListener('change',()=>{if(state)render(state);});
 ipcRenderer.on('desktop-dock-cue',(_event,kind)=>companion?.cue(kind));
 ipcRenderer.on('desktop-dock-state',(_event,next)=>render(next));
 ipcRenderer.on('dictation-dock-level',(_event,value)=>{emit('dictation-dock-level',value);if(state?.dictation?.state==='recording')companion?.level(value);if(state?.mode==='dictation')for(let i=1;i<=4;i++){const v=roots.dictation?.getElementById('dock').style.getPropertyValue('--bar-'+i);mark.style.setProperty('--bar-'+i,v||'1');}});
 mark.onclick=()=>{
  if(state?.preferences.companion&&state.enabled.dictation){
   // A second tap still squeezes Moonie but must not restart the microphone in the same burst.
   const time=performance.now();
   if(time-lastTap>440)started=false;
   lastTap=time;
   if(started&&state.dictation.state!=='recording')return;
   started=true;
  }
  if(mark.getAttribute('aria-disabled')==='true')return;
  if(state?.preferences.companion)send('primary');
  else if(state?.mode==='media')send('expand');
  else if(state?.mode==='dictation')ipcRenderer.send('dictation-dock-action','toggle');
 };
 function secondary(e){
  e.preventDefault();
  if(details.toggle())recheck?.();
  else send('switch');
 }
 mark.oncontextmenu=secondary;
 function contains(node,x,y,radius=0){
  const r=node.getBoundingClientRect();
  if(x<r.left||x>r.right||y<r.top||y>r.bottom)return false;
  const rad=Math.min(radius,r.width/2,r.height/2);
  return !rad||Math.hypot(Math.max(r.left+rad-x,0,x-r.right+rad),Math.max(r.top+rad-y,0,y-r.bottom+rad))<=rad;
 }
 function locate(x,y,moved){
  if(!state)return '';
  const part=companion?.point(x,y,moved);
  if(part==='tools'||part==='card')return part;
  const player=state.preferences.companion&&state.mode==='media';
  const panel=roots.media?.getElementById('panel');
  const surface=document.getElementById('media');
  const shown=!surface.hasAttribute('data-reveal')||surface.hasAttribute('data-show');
  if(state.expanded&&player&&shown&&panel&&contains(panel,x,y,21))return 'capsule';
  if(solo&&details.visible()&&contains(document.getElementById('dictation'),x,y,18))return 'capsule';
  if(part==='mark'||contains(mark,x,y,state.preferences.companion?16:0))return 'mark';
  if(solo)return '';
  return state.expanded&&!player&&contains(document.getElementById('capsule'),x,y,49)?'capsule':'';
 }
 function aim(moved){
  if(!state||drag)return;
  const next=cursor?locate(cursor.x,cursor.y,moved):'';
  if(point!==next){document.documentElement.dataset.point=point=next;}
  if(solo){
   if(interactive!==!!point){interactive=!!point;send('pointer',interactive);}
   return;
  }
  const over=point==='mark'||point==='capsule';
  if(hover!==over){
   hover=over;interactive=!!point;
   ipcRenderer.send('desktop-dock-action',{action:'hover',value:hover,interactive,epoch:state.epoch});
  }else if(interactive!==!!point){
   interactive=!!point;send('pointer',interactive);
  }
 }
 recheck=()=>aim(false);
 document.addEventListener('mousemove',e=>{cursor={x:e.clientX,y:e.clientY};aim(true);});
 document.addEventListener('mouseleave',()=>{
  cursor=null;
  companion?.point(-1000,-1000,true);aim(true);
 });
 document.addEventListener('pointerdown',e=>{
  cursor={x:e.clientX,y:e.clientY};
  aim(false);drag=interactive;
  pressedMark=point==='mark';
  if(pressedMark&&[0,2].includes(e.button)){
   const time=performance.now();
   if(time-lastTap>440)started=false;
   lastTap=time;
   companion?.press();
  }
  // Reduced motion disables the wing response, not dragging.
  grip.down(e,pressedMark&&!!companion&&document.documentElement.hasAttribute('data-companion')&&
   !state.fullscreen&&document.documentElement.dataset.active!=='true',motion()!=='reduced');
 },true);
 function release(e){
  drag=false;
  if(grip.up(e)){pressedMark=false;cursor=null;aim(false);return;}
  cursor={x:e.clientX,y:e.clientY};aim(false);
 }
 document.addEventListener('pointerup',release,true);
 document.addEventListener('pointercancel',interrupted,true);
 mark.addEventListener('lostpointercapture',e=>{
  if(grip.owns(e.pointerId))interrupted();
 });
 // Forward hits on opaque pixels outside the 32 DIP target to the same button. The canvas has no input
 // rectangle of its own.
 document.addEventListener('click',e=>{
  if(grip.swallow(e))return;
  if(pressedMark&&point==='mark'&&!e.composedPath().includes(mark)){
   e.preventDefault();e.stopPropagation();mark.click();
  }
  pressedMark=false;
 },true);
 document.addEventListener('contextmenu',e=>{
  if(point==='mark'&&!e.composedPath().includes(mark)){
   secondary(e);
  }else if((point==='capsule'||point==='card')&&state?.preferences.companion&&
   state.mode==='media'&&state.expanded){
   e.preventDefault();send('fold');
  }
 },true);
 document.getElementById('capsule').addEventListener('transitionend',()=>aim(false));
});
}
module.exports=initializeDesktopDock;
