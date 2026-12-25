import {createReveal} from './reveal.mjs';

const bridge=window.desktopDock;
const byId=id=>document.getElementById(id);
const tools=byId('duet'),card=byId('card-toggle');
let state,actor,actorTask,presenter,widgetTask,ask=0,inside=false,speech,invitation;
let pending=Promise.resolve();
let warmup=0,player,sheetReady=false;
function syncPlayer(){
  // Keep the compact player visible until the lyrics card mounts. Folding hides both immediately.
  player?.show(state.playerOpen&&!(state.sheet&&sheetReady),state.reduced);
}
function ready(visible){
  sheetReady=visible;
  syncPlayer();
}

function inBounds(r,x,y,radius=0) {
  if(x<r.left||x>r.right||y<r.top||y>r.bottom)return false;
  const corner=Math.min(radius,r.width/2,r.height/2);
  return !corner||Math.hypot(Math.max(0,r.left+corner-x,x-r.right+corner),
    Math.max(0,r.top+corner-y,y-r.bottom+corner))<=corner;
}
function showTools(value) {
  if(inside===value)return;
  inside=value;
  if(ask)clearTimeout(ask);
  if(value&&!tools.hidden)tools.setAttribute('data-visible','');
  else ask=setTimeout(()=>{
    tools.removeAttribute('data-visible');
    bridge.recheck();
  },670);
}
function point(x,y,moved) {
  const bat=actor?.point(x,y,moved);
  const onTools=tools.hasAttribute('data-visible')&&!tools.hidden&&inBounds(tools.getBoundingClientRect(),x,y,14);
  const onCard=presenter?.contains(x,y);
  if(bat==='mist'&&!onTools&&!onCard){showTools(false);return '';}
  if(moved&&!tools.hidden){
    const mark=byId('mark').getBoundingClientRect();
    const close=Math.hypot(x-mark.x-16,y-mark.y-16);
    showTools(onTools||bat||onCard||close<(inside?82:45));
  }
  return onTools?'tools':onCard?'card':bat?'mark':'';
}
function change(name,value) {
  // Serialize taps against saved state so a slow write cannot undo the next tap.
  pending=pending.then(async()=>{
    const current=state.preferences;
    const next=typeof value==='boolean'?value:!current[name];
    const reply=await bridge.change({[name]:next});
    if(reply?.ok&&current===state.preferences)render({...state,preferences:reply.settings});
  }).catch(()=>{});
}
function label(button,checked,text) {
  button.setAttribute('aria-pressed',String(checked));
  button.setAttribute('aria-label',text);
  button.title=text;
}
function score(key,lines) {
  speech=!actor&&lines&&state?.preferences.companion?{key,lines}:null;
  actor?.syncLyrics(key,lines);
}
function render(next) {
  const previous=state;
  state=next;
  const {preferences:p,labels:l={}}=state;
  const permitted=next.show&&next.media;
  if(permitted&&p.companion){
    if(!player){
      const el=byId('media');
      el.setAttribute('data-reveal','');
      player=createReveal(el,bridge.recheck,true);
    }
    if(!next.sheet)sheetReady=false;
    // Keep the compact player folded until React finishes reopening the lyrics card.
    if(!next.sheet||sheetReady)syncPlayer();
  }else if(player){
    player.dispose();player=null;
    byId('media').removeAttribute('data-reveal');
  }
  tools.hidden=!permitted||(!p.companion&&!p.widget)||
    ['arming','processing','recording'].includes(next.dictation);
  if(tools.hidden){inside=false;tools.removeAttribute('data-visible');}
  if(p.companion)label(card,next.playerOpen,next.playerOpen?l.collapse||'Collapse media player':l.expand||'Expand media player');
  else label(card,p.widget,p.widget?l.closeCard||'Close Now Playing':l.openCard||'Open Now Playing');
  if(actor)actor.render(state);
  else if(!actorTask&&p.companion&&state.show){
    actorTask=import('./companion.js').then(m=>m.companion(byId('moonie'),bridge.recheck)).then(value=>{
      actor=value;actor.render(state);
      if(invitation){actor.signal(invitation);invitation=null;}
      if(speech){actor.syncLyrics(speech.key,speech.lines);speech=null;}
    }).catch(()=>{
      document.documentElement.setAttribute('data-companion-failed','');
      document.documentElement.removeAttribute('data-companion');
      byId('moonie').hidden=true;
    });
  }
  const present=permitted&&(p.companion?next.sheet:p.widget);
  if(presenter)presenter.render(next,previous);
  else if(!widgetTask){
    if(present)prepare();
    // Load the lyrics module when the player opens. Defer the lookup until the lyrics card is visible.
    else if(!warmup&&p.companion&&p.lyrics&&next.source?.sourceHost==='open.spotify.com'&&next.playerOpen&&next.dictation==='idle'){
      warmup=requestIdleCallback(()=>{
        warmup=0;
        if(!widgetTask&&state.playerOpen&&state.dictation==='idle'&&state.source)prepare();
      });
    }
  }
}
function prepare(){
  widgetTask=import('./NowPlaying.jsx').then(({createPresenter})=>{
    presenter=createPresenter(byId('presenter'),{change,score,ready,recheck:bridge.recheck});
    presenter.render(state);
  }).catch(()=>{widgetTask=null;});
}
card.onclick=()=>{
  if(state?.preferences.companion)bridge.player();
  else change('widget');
};
window.addEventListener('unload',()=>{
  clearTimeout(ask);if(warmup)cancelIdleCallback(warmup);
  player?.dispose();presenter?.dispose();actor?.dispose();
},{once:true});
function cue(kind){
  if(actor)actor.signal(kind);
  else if(state?.preferences.companion)invitation=kind;
}
bridge.connect({render,level:value=>actor?.level(value),press:()=>actor?.press(),point,cue,
  carry:input=>actor?.carry(input)});
