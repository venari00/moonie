import {createPerformance} from './moonie/performance.mjs';
import {createMoonieRenderer} from './moonie/renderer.mjs';
import {createFlight} from './moonie/flight.mjs';
import {createAsides} from './moonie/asides.mjs';

const seconds=()=>performance.now()/1000;

// A held pose needs no frame loop. Input or a state change can interrupt the wait for the next breath.
export async function companion(canvas,onPaint) {
  const rig=await createMoonieRenderer(canvas);
  const animator=createPerformance(seconds());
  const flight=createFlight(animator);
  const asides=createAsides(document.getElementById('moonie-aside'));
  const html=document.documentElement;
  let state=null,geometry,frame=0,timer=0,painted=false,live=false,due=0;
  let offset=0,rise=0,cursor,away=false,greeted=false;
  // A positive sign moves toward panels on the left; panels on the right reverse the direction.
  let toward=1;
  function cancel() {
    if(frame)cancelAnimationFrame(frame);
    if(timer)clearTimeout(timer);
    frame=timer=due=0;
  }
  function wake() {
    due=0;
    if(!live||frame)return;
    if(timer)clearTimeout(timer);
    timer=0;frame=requestAnimationFrame(draw);
  }
  function resize() {
    const rect={left:canvas.offsetLeft,top:canvas.offsetTop,width:canvas.offsetWidth,height:canvas.offsetHeight};
    const anchor=document.getElementById('mark').getBoundingClientRect();
    const scale=Math.min(3.25,Math.max(1.68,window.devicePixelRatio*1.24));
    const x=anchor.left+anchor.width/2,y=anchor.top+anchor.height/2;
    geometry={rect,x,y,args:[Math.round(rect.width*scale),Math.round(rect.height*scale),
      (x-rect.left)*scale,(y-rect.top)*scale,66*scale]};
  }
  function draw() {
    frame=0;
    if(!live)return;
    if(!geometry)resize();
    const t=seconds();
    if(t<due-.003){frame=requestAnimationFrame(draw);return;}
    flight.sample(t);
    const {pose,wait,hint,resting}=animator.tick(t);
    const next=Math.round(pose.roam*10)/10;
    if(next!==offset){
      offset=next;
      canvas.style.transform=offset?'translateX('+(-offset*toward)+'px)':'';
    }
    rise=pose.lift*pose.size*66/1468;
    rig.draw(pose,...geometry.args,resting);
    const {rect,x,y}=geometry;
    const moved=offset>24||pose.outside>.27||
      !rig.hits((x+offset*toward-rect.left)/rect.width,(y-rect.top)/rect.height);
    if(moved!==away)html.toggleAttribute('data-away',away=moved);
    if(!painted){painted=true;html.toggleAttribute('data-companion',true);}
    if(cursor&&cursor.y>=geometry.rect.top&&(toward>0?cursor.x>=geometry.rect.left-90:
      cursor.x<=geometry.rect.left+geometry.rect.width+90))onPaint();
    if(hint)asides.suggest(hint,state,t);
    if(!Number.isFinite(wait))return;
    due=t+wait;
    // A held pose can wait until the next breath without waking the GPU for a cached frame.
    if(wait>=.08)timer=setTimeout(()=>{timer=0;draw();},
      Math.max(1,Math.ceil((due-seconds())*1000)));
    else if(wait<=.018)frame=requestAnimationFrame(draw);
    else timer=setTimeout(()=>{timer=0;frame=requestAnimationFrame(draw);},
      Math.max(1,(due-seconds())*1000-6));
  }
  function render(next) {
    const active=next.show&&next.preferences.companion&&!document.hidden;
    const side=next.layout?.side==='right'?-1:1;
    const needsResize=!state||next.layout.gutter!==state.layout.gutter||side!==toward||
      (next.layout.below||0)!==(state.layout.below||0);
    if(side!==toward){
      toward=side;
      canvas.style.transform=offset?'translateX('+(-offset*toward)+'px)':'';
    }
    if(!active||next.compact&&!next.playerOpen||next.language!==state?.language||
      next.preferences.sassiness!==state?.preferences.sassiness||
      !next.preferences.asides||next.reduced||next.fullscreen||next.dictation!=='idle'||
      next.source?.id!==state?.source?.id||next.source?.title!==state?.source?.title||
      next.source?.generation!==state?.source?.generation||
      next.greeting!==state?.greeting)asides.clear();
    state=next;
    if(!active) {
      live=painted=false;cancel();
      canvas.hidden=true;geometry=null;
      html.removeAttribute('data-companion');html.removeAttribute('data-away');away=false;
      return;
    }
    const t=seconds(),fresh=!live;
    live=true;canvas.hidden=false;
    if(needsResize)geometry=null;
    const changed=animator.update({...next,compact:false,focused:next.fullscreen,
      occupied:next.compact||next.media&&next.preferences.widget,
      presenting:next.media&&next.preferences.widget&&!next.compact,
      sassiness:next.preferences.sassiness,
      sampleAt:t-Math.max(0,(Date.now()-(next.sampledAt||Date.now()))/1000)},t);
    if(!greeted){greeted=true;animator.signal('hello',t);}
    if(fresh||changed||needsResize)wake();
  }
  const rescale=()=>{geometry=null;wake();};
  // Moving to a monitor with a different scale need not change the CSS dimensions.
  let resolution;
  function watchScale(){
    resolution=window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    resolution.addEventListener('change',scaleChanged,{once:true});
  }
  function scaleChanged(){watchScale();rescale();}
  watchScale();
  const visibility=()=>{if(state)render(state);};
  window.addEventListener('resize',rescale);
  const offline=()=>signal('unplugged');
  window.addEventListener('offline',offline);
  document.addEventListener('visibilitychange',visibility);
  function point(x,y,moved) {
    if(!geometry||!live||flight.active())return false;
    const {rect}=geometry;
    const u=(x+offset*toward-rect.left)/rect.width,v=(y-rect.top)/rect.height;
    const solid=rig.hits(u,v);
    if(moved){
      cursor=x<0||y<0?null:{x,y};
      const t=seconds();
      const trail=solid?null:rig.wipe(u,v,t);
      if(trail?.same)return 'mist';
      if(trail&&animator.erase(trail,t)){wake();return 'mist';}
      if(animator.point(x-geometry.x+offset*toward,y-geometry.y+rise,t))wake();
    }
    return solid;
  }
  function signal(name){if(live&&animator.signal(name,seconds()))wake();}
  function carry(input){
    if(input&&!live)return;
    const delay=flight.move(input,seconds());
    cursor=null;wake();
    return delay;
  }
  function syncLyrics(key,lines) {animator.syncLyrics(key,lines);}
  function level(value){if(live)animator.rms(value,seconds());}
  function press(){if(live){animator.press(seconds());wake();}}
  function dispose() {
    live=false;cancel();asides.clear();
    resolution.removeEventListener('change',scaleChanged);
    window.removeEventListener('resize',rescale);
    window.removeEventListener('offline',offline);
    document.removeEventListener('visibilitychange',visibility);
  }
  return {render,point,syncLyrics,level,press,dispose,signal,carry};
}
