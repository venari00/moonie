import {REST} from './renderer.mjs';
import {clamp,smooth} from './surface.mjs';
import {createMotion} from './motion.mjs';
import {gesture,choose,duration} from './gestures.mjs';
import {reactionFor,musical,performScene,sceneDuration} from './reactions.mjs';
import {dance,scoreTrack} from './score.mjs';
import {markedTempo,musicStyle} from './genre.mjs';
import {pointerGestures,trackCues} from './cues.mjs';
import {createTouch} from './touch.mjs';
import {createListener} from './listening.mjs';
import {createDirector} from './director.mjs';
import {intermission} from './intermission.mjs';
import {createChorus} from './chorus.mjs';
import {manners} from './manners.mjs';
import {onGlass,watchWipe} from './doodles.mjs';
import {nestTime} from './nest.mjs';

export const songKey = source => source ? JSON.stringify([source.id,source.generation,source.title,source.artist]) : '';
const phrase = (name,start,side,strength=1,speed=1) =>
  ({name,start,side,strength,length:duration[name]/speed});
function apply(p,action,now) {
  if(action)gesture(p,action.name,(now-action.start)/action.length,action.side,action.strength);
}
function ended(action,now) {return !action || now>=action.start+action.length;}
const results={inserted:'done',clipboard:'done',canceled:'pause',empty:'puzzled',noaudio:'puzzled',recovery:'retry',error:'puzzled'};
const active = state => ['arming','recording','processing'].includes(state);
const movie = kind => ['popcorn','hide','shades','bashful','tissue','band'].includes(kind);
const mayRoam = new Set(['hover','moth','catch','shadow','coffee','meteor','magus']);
const darkGlasses = kind => kind==='jazz'||kind==='shades';
const hasBucket = kind => kind==='popcorn'||kind==='bite';

// Retract the previous accessory in its own coordinates before attaching another. Keep the bucket across a
// pause so it does not reappear mid-gesture.
export function passProp(previous,target){
  const from=previous.prop,to=target.prop;
  if(!from||from===to||hasBucket(from)&&hasBucket(to))return true;
  const glasses=previous.glasses>.023&&darkGlasses(from)!==darkGlasses(to);
  if(previous.item<.023&&!glasses)return true;
  target.item=0;
  if(glasses)target.glasses=0;
  return false;
}

// Advance motion in monotonic seconds. Use local time only for calendar events. The scheduler returns the next
// wake delay; it does not read the microphone, filesystem or network.
export function createPerformance(now=0,random=Math.random,localTime=()=>new Date()) {
  const motion=createMotion(),director=createDirector(now,random,localTime);
  const events=trackCues(), touch=pointerGestures(), habit=manners(), chorus=createChorus();
  let last=now, lastActivity=now, lastApproach=-100, lastInput=now;
  let sleepAt, sleepy=false, nextBlink, nextTrick, lastTrick, lastPause, lastGreet;
  let gestureNow=null, blink=null, scene=null, settle=now, since=now, aside;
  let compact=false, reduced=false, sass=.55, focus=false, visible=false, occupied=false;
  let state='idle', resultId, saver=false, drowsy=0;
  const listener=createListener(),pressure=createTouch(),reply=intermission();
  let x=0, y=0, presence=0, near=false, flight=null;
  let key='', score=scoreTrack(''), mediaTime=0, sampleAt=now, playing=false, kind='idle', accent='';
  let album,film,host,genre,feel,tempo;
  let trackAt=now, sceneAt=Infinity, startDelay=false;
  let bedding=null;
  const side=()=>random()<.5?-1:1;
  const range=(a,b)=>a+(b-a)*random();
  const lively=()=>playing&&musical(kind)&&reply.mode!=='sulk';
  const sleepDelay=()=>range(255,437)*(1-.69*drowsy);
  const vary=(options,last)=>{
    const fresh=options.filter(o=>o!==last);
    return fresh[Math.floor(random()*fresh.length)]??options[0];
  };
  function scheduleIdle(t) {
    sleepAt=t+sleepDelay();
    nextTrick=t+range(28,62)*(1.23-.66*sass);
    nextBlink=t+range(3.4,8.5);
  }
  scheduleIdle(now);
  function stir(t,seconds=.53) {
    settle=Math.max(settle,t+seconds);
    if(t-last>.14)last=t-.016;
  }
  function cue(name,t,sign=side(),strength=1) {
    if(!duration[name])return;
    gestureNow=phrase(name,t,sign,strength,range(.92,1.08));
    stir(t);
  }
  function act(name,t,context=name,sign=side()) {
    if(!sceneDuration[name]||reduced||flight||active(state))return;
    scene={kind:name,start:t,side:sign,context,length:sceneDuration[name]*(['coffee','drop','duet'].includes(name)?1:range(.93,1.08))};
    aside=name==='coffee'?null:name==='bite'?'bite':context;
    gestureNow=null;
    stir(t);
  }
  function wake(t,stretch) {
    lastActivity=t;
    sleepAt=t+sleepDelay();
    if(sleepy) {
      sleepy=false;stir(t,1.3);
      if(stretch)cue('wake',t);
    }
  }
  function pack(t){
    if(scene?.kind!=='nest'||scene.context.laid!=null)return;
    scene.context.laid=Math.min(nestTime.rest,t-scene.start);
    scene.start=t-nestTime.alarm;
    scene.length=nestTime.end;
    wake(t,false);stir(t);
  }
  function bed(pattern,t,allowed){
    const next=allowed&&pattern||null;
    if(next===bedding)return false;
    bedding=next;
    if(next){
      sleepy=false;
      aside=blink=gestureNow=null;
      scene={kind:'nest',context:{pattern:next},start:t,side:-1,length:Infinity};
    }else if(allowed)pack(t);
    else if(scene?.kind==='nest')scene=null;
    return true;
  }
  function planScene(t,first) {
    const delay=first?range(1.5,3.4):range(121,308)*(1.37-sass*.65);
    sceneAt=playing&&accent&&sass>0?t+delay:Infinity;
    startDelay=first;
  }
  function update(input,t) {
    const {source,dictation='idle',feedback,revision}=input;
    const nextKey=songKey(source), run=source?.playing===true;
    const changedTrack=key!==nextKey;
    const lostSong=playing&&musical(kind)&&!nextKey;
    const stateChanged=dictation!==state;
    const newResult=revision!==resultId;
    if(changedTrack||stateChanged||input.reduced||input.focused)aside=null;
    const nextSass=clamp((input.sassiness??55)/100);
    const small=!!input.compact, show=!!input.presenting;
    let changed=stateChanged||changedTrack||run!==playing||reduced!==!!input.reduced||
      small!==compact||focus!==!!input.focused||show!==visible||nextSass!==sass||
      occupied!==!!input.occupied||saver!==!!input.power?.saver||drowsy!==(input.power?.drowsy||0);
    focus=!!input.focused;
    occupied=!!input.occupied;
    saver=!!input.power?.saver;
    drowsy=clamp(input.power?.drowsy||0);
    if(drowsy)sleepAt=Math.min(sleepAt,lastActivity+240*(1-.71*drowsy));
    if(sass!==nextSass) {
      sass=nextSass;
      if(!sass){scene=null;gestureNow=null;}
      planScene(t,true);
    }
    reduced=!!input.reduced;
    if(changedTrack||reduced||active(dictation)||!sass||focus||flight)reply.clear();
    else if(reply.advance(t)){changed=true;stir(t);}
    // Album or genre tags can arrive after the title. Update the style without restarting playback, the lyric
    // clock or the pause.
    if(changedTrack||album!==source?.album||film!==source?.film||host!==source?.sourceHost||genre!==source?.genre){
      album=source?.album;film=source?.film;host=source?.sourceHost;genre=source?.genre;
      const wasMusic=musical(kind);
      kind=reactionFor(source);
      const music=musical(kind)?musicStyle(source):null;
      feel=music?.feel;
      tempo=music?markedTempo(source):undefined;
      const nextAccent=music?music.accent||'groove':sceneDuration[kind]||kind==='watch'?kind:'';
      if(changedTrack){
        key=nextKey;score=scoreTrack(key);trackAt=t;scene=null;chorus.reset();
      }else{
        if(wasMusic!==musical(kind))reply.clear();
        if(scene?.context===accent&&accent!==nextAccent)scene=null;
      }
      if(!changedTrack&&nextAccent!==accent){
        accent=nextAccent;planScene(t,true);
      }else accent=nextAccent;
      changed=true;
    }
    const newSample=input.sampleAt??t;
    const expected=mediaTime+(playing?t-sampleAt:0);
    const position=(source?.position||0)+(run?Math.max(0,t-newSample):0);
    const event=events({key,source,was:playing,run,expected,position,music:musical(kind),now:t});
    if(changedTrack||run!==playing||Math.abs(expected-position)>.18) {
      // Do not restart the clock on hover, theme or window events.
      mediaTime=position;sampleAt=t;
    }
    if(changedTrack||run!==playing) {
      const interactive=!changedTrack&&musical(kind)&&!reduced&&sass>0&&!focus&&!flight;
      let carryOn=false;
      if(!active(dictation)) {
        wake(t,false);
        if(run){
          const previous=reply.mode;
          carryOn=interactive&&reply.resume(t,sass);
          if(previous!=='sulk'&&reply.mode==='sulk')aside='sulk';
          // Clear idle props on the first playing sample, even if the track was already selected while paused.
          scene=null;
          if(carryOn)gestureNow=blink=null;
          else cue('track',t);
        }
        else if(playing){
          scene=null;
          const finished=interactive&&source?.duration>28&&t-trackAt>9&&
            position>=source.duration-.45&&expected>=source.duration-1.32;
          if(finished&&sass>.42&&!saver&&input.preferences?.asides!==false){
            reply.clear();act('oneMore',t);
          }else if(interactive){
            gestureNow=blink=null;
            reply.pause(t,position,motion.pose.blink);
          }else if(lostSong&&sass>.3&&!focus&&!reduced)act('stunned',t);
          else if(!changedTrack&&movie(kind)&&sass>.13&&(lastPause!=='bite'||random()<.72)){
            lastPause='bite';act('bite',t,kind);
          }else{
            const long=t-trackAt>900&&!reduced&&sass>.2;
            lastPause=vary(long?['pause','stretch','look']:['pause','pause','look','listen','tuck'],lastPause);
            cue(lastPause,t);
          }
        }
      }
      if(run)trackAt=carryOn?t-.6:t;
      playing=run;
      planScene(t,true);
    }else if(event&&sass>.17&&!near&&!scene&&!compact&&!active(state)&&!reply.mode) {
      act(event,t);changed=true;
    }
    if(stateChanged) {
      state=dictation;since=t;listener.reset();gestureNow=scene=null;
      wake(t,false);
      if(playing)planScene(t,false);
    }
    if(newResult) {
      resultId=revision;
      if(!active(state)&&results[feedback]){
        cue(results[feedback],t);scene=null;changed=true;
      }
    }
    if(small!==compact || show!==visible) {
      wake(t,false);
      if(small)scene=null;
      if(show&&!visible&&!small&&!active(state)&&!reply.mode)cue('present',t,-1);
      compact=small;visible=show;
    }
    if(occupied||focus){
      if(scene&&(mayRoam.has(scene.kind)||onGlass(scene.kind)))scene=null;
      if(gestureNow&&mayRoam.has(gestureNow.name))gestureNow=null;
    }
    // A snapshot caused by expanding the drag surface belongs to the same gesture.
    const spontaneous=!reduced&&!focus&&!saver&&state==='idle'&&sass>=.2;
    if(!spontaneous)habit.reset();
    const response=habit.update(input,t,spontaneous&&!flight&&!stateChanged&&!changedTrack&&
      run&&source&&playing&&!reply.mode&&!newResult);
    if(response&&(!scene||['metal','jazz','bass','conduct','chain','lightstick','heart'].includes(scene.kind))){
      act(response,t);changed=true;
    }
    if(bed(input.nest,t,!reduced&&!focus&&!flight&&!occupied&&!saver&&!playing&&sass>=.25&&state==='idle'))changed=true;
    if(changed)stir(t);
    if(reduced){
      pressure.reset();
      sleepy=false;gestureNow=blink=scene=null;
      scheduleIdle(t);planScene(t,false);
    }
    return changed;
  }
  function syncLyrics(identity,nextLines) {
    // Keep the score keyed to the track after its lyrics card closes. Folding the card must not trigger a
    // lookup.
    if(!key||identity!==key||!nextLines?.length)return;
    score=scoreTrack(key,nextLines);
  }
  function signal(name,t) {
    return !reduced&&sass>0&&director.signal(name,t);
  }
  function erase(event,t){
    if(!scene||!onGlass(scene.kind)||event.same||active(state)||reduced)return false;
    scene.wipe={...event,t};
    if(event.removed>=.4&&scene.erased===undefined){
      scene.erased=t;
      scene.puppy=random()<.33;
    }
    lastInput=t;lastActivity=t;
    near=false;presence=x=y=0;
    return true;
  }
  function point(dx,dy,t) {
    if(reduced||flight)return false;
    const distance=Math.hypot(dx,dy),close=distance<174;
    if(!close&&!near)return false;
    const playful=!active(state)&&!reply.mode&&!focus&&!saver&&!occupied&&sass>.18;
    const hint=touch(dx,dy,t)||(playful&&!scene&&!playing&&!sleepy?habit.point(dx,dy,t,sass,random):'');
    if(close&&scene?.kind==='nest')pack(t);
    if(close&&scene?.kind==='hello'&&t-scene.start<scene.length*.601)scene.context='answered';
    if(hint&&!active(state)&&!reply.mode&&scene?.kind!=='dizzy'&&scene?.kind!=='nest'&&!onGlass(scene?.kind)){
      if(scene?.kind==='pet'&&hint==='pet')scene.start=t-.37;
      else act(hint,t,hint,dx<0?-1:1);
    }
    const weight=smooth(174,42,distance);
    const nextX=clamp(dx/60,-1,1)*weight,nextY=clamp(dy/57,-1,1)*weight;
    if(!hint&&close===near&&Math.abs(x-nextX)+Math.abs(y-nextY)<.032)return false;
    x=nextX;y=nextY;presence=weight;
    if(close) {
      const napping=sleepy;
      wake(t,!active(state));
      if(scene?.kind==='roost'||scene?.kind==='sleepycap'){scene=null;cue('wake',t);}
      if(napping&&playful&&!playing&&!scene&&random()<.2+.3*sass&&habit.nap(t))act('blanket',t);
      if(!near&&!scene&&!napping&&!playing&&!reply.mode&&!compact&&!active(state)&&t-lastApproach>20) {
        if(random()<.28*sass)cue('dodge',t,dx<0?-1:1,.42+.6*sass);
        else {
          lastGreet=vary(['ear','ear','peek','look','wonder'],lastGreet);
          cue(lastGreet,t,dx<0?-1:1,lastGreet==='ear'?.72:.64);
        }
        lastApproach=t;
      }
    }
    near=close;lastInput=t;stir(t,.53);return true;
  }
  function press(t) {
    if(reduced)return;
    wake(t,false);
    if(!focus&&!saver&&state==='idle'&&sass>=.2)habit.press(t);
    if(scene?.kind!=='dizzy')scene=null;
    gestureNow=null;
    const hold=pressure.press(t);
    if(hold>3&&!focus&&!saver&&state==='idle'&&sass>=.2)aside='dizzy';
    stir(t,hold);
  }
  function drag(dx,dy,t) {
    if(dx==null){
      if(!flight)return;
      flight=null;
    }
    if(reduced||active(state))return;
    scene=gestureNow=null;near=false;
    reply.clear();
    if(dx!=null)flight={x:clamp(dx,-1,1),y:clamp(dy,-1,1),t};
    wake(t,false);stir(t,.74);
  }
  function landed(t,shaken,distance){
    if(reduced||active(state)||flight||focus||saver||sass<.2)return;
    const response=habit.landed(t,shaken,distance);
    if(response==='bow')cue('bow',t,-1);
    if(response==='map')act('map',t);
  }
  function rms(value,t) {
    if(state==='recording'&&!reduced) {
      if(listener.listen(value,t))stir(t,.51);
    }
  }
  function watchTime(t) {
    if(scene?.kind==='nest')return;
    const finished=reply.advance(t);
    if(reply.mode)return;
    if(finished){
      // After a protest, schedule the next scene from the current time rather than catching up.
      if(finished==='sulk'&&playing){trackAt=t;planScene(t,true);}
      nextBlink=t+range(2,5);stir(t);
    }
    if(t>=nextBlink&&!sleepy) {
      blink=phrase(random()<.14?'double':'blink',t,1,1,range(.9,1.21));
      nextBlink=t+range(4.1,10.5);
    }
    if(flight||compact||active(state))return;
    const hat=habit.after(t,pressure.spinning(t));
    if(hat&&sass>=.2&&!focus&&!saver){
      act(hat,t);return;
    }
    // A stationary pointer over the player must not postpone a cover indefinitely. Gestures, recording and
    // reduced motion still take priority.
    if(playing&&kind==='avert'&&startDelay&&t>=sceneAt&&!scene&&ended(gestureNow,t)){
      const choice=director.select('avert',sass,false);
      act(choice.kind,t,'avert');
      planScene(t,false);
      return;
    }
    const free=!near&&!scene&&ended(gestureNow,t);
    if(lively()&&score.cues.length){
      const position=mediaTime+Math.max(0,t-sampleAt);
      const number=chorus.next(score,position,t,free&&!saver&&!focus&&sass>.25,
        kind==='rave'||feel==='backbeat',()=>random()<.41+.58*sass);
      if(number){act(number,t);return;}
    }
    const quiet=focus||saver||occupied||playing||sass<.25;
    const offer=director.next(t,sass,free&&!lively()&&!focus,quiet);
    if(offer){
      wake(t,false);act(offer.kind,t,offer.context);return;
    }
    if(!free||sleepy)return;
    if((!playing&&t>=sleepAt) ||
      (playing&&kind==='podcast'&&t-Math.max(trackAt,lastActivity)>160)) {
      cue('yawn',t);sleepy=true;since=t;return;
    }
    if(t>=sceneAt) {
      // Skip optional opening scenes in focus or power-saving mode.
      const opening=accent==='groove'?.22+.4*sass:.6+.63*sass;
      if(!(accent==='groove'&&(focus||saver))&&random()<(startDelay?opening:sass*.84)){
        const choice=director.select(accent,sass,kind==='rave'||feel==='backbeat'||feel==='drop');
        act(choice.kind,t,choice.context);
      }
      planScene(t,false);
    }
    if(!scene&&!lively()&&t>=nextTrick) {
      const restrained=quiet||t-lastInput<6||t-lastActivity<12;
      const calm=focus||saver||playing||sass<.25||t-lastInput<6||t-lastActivity<12;
      const treat=director.surprise(t,sass,calm,occupied);
      if(treat)act(treat,t);
      else {
        const selected=playing&&kind==='avert'?vary(['tuck','preen','ear','nod'],lastTrick):choose(random,lastTrick,restrained);
        cue(selected,t,side(),range(.72,1)*(.65+.57*sass));
        lastTrick=selected;
      }
      nextTrick=t+range(28,72)*(1.38-.81*sass)*(focus?1.58:1);
    }
  }
  function carried(p,t) {
    const slow=Math.exp(-7*Math.max(0,t-flight.t-.032));
    const dx=flight.x*slow,dy=flight.y*slow;
    p.turn=.15*dx;p.roll=-.21*dx;p.lean=-81*dx;
    p.nod=.16*dy;p.lookX=dx;p.lookY=dy;p.alert=.97;
    p.earR=.21+dx*.38+dy*.24;p.earL=.21-dx*.38+dy*.2;
    p.left=.43+.46*dx;p.right=.43-.46*dx;
    p.strokeL=.78*dy;p.strokeR=.79*dy;p.bow=-dx*.23;
    p.mouth=.33*Math.hypot(dx,dy);p.round=.86;
  }
  function compose(t) {
    const p={...REST,size:compact?.605:1};
    let pulse;
    if(reduced) {
      if(active(state)){listener.pose(p,state,0,since,true);p.lookY=-.36;}
      if(results[state]==='puzzled'||state==='recovery')p.worry=.91;
      return p;
    }
    const age=t-now;
    const sleeping=sleepy?smooth(.55,1.89,t-since):0;
    const breathe=age/5.64+.036*Math.sin(.55*age);
    const phase=breathe-Math.floor(breathe);
    p.breath=(sleepy?.019:.01)*Math.sin(Math.PI*Math.min(1,phase/.702))**2;
    p.earL+=p.breath*1.7;p.earR+=p.breath*1.3;
    if(sleepy) {
      p.blink=1;p.nod=.185*sleeping;p.roll=.13*sleeping;
      p.squash=.092*sleeping;p.earL+=.57*sleeping;p.earR+=.49*sleeping;
      p.bow+=.114*sleeping;p.lookY=1;
    } else if(active(state))listener.pose(p,state,t-since,t);
    else if(flight)carried(p,t);
    else if(lively()||reply.moving(t)) {
      const time=reply.moving(t)?reply.time(t):mediaTime+Math.max(0,t-sampleAt);
      let drive=kind==='rave'?1.22:kind==='sway'?.61:1;
      drive*=(.74+.43*sass)*(compact?.48:focus?.74:1)*smooth(.02,.75,t-trackAt);
      if(near||saver)drive*=.66;
      drive*=reply.gain(t);
      if(scene||gestureNow&&!ended(gestureNow,t))drive*=scene?.kind==='favourite'?.065:.42;
      pulse=dance(p,score,time,drive,feel,tempo);
    } else if(reply.mode) {
      // Keep the pause reaction's gaze even while the player is visible.
    } else if(playing&&kind==='avert') {
      p.lookX=.74;p.lookY=.42;p.turn=.11;p.nod=.05;p.roll=-.06;p.alert=.22;
    } else if(playing) {
      p.lookY=-.48;p.nod=-.04;p.roll=.054;p.alert=.41;
    } else if(visible) {
      p.turn=-.088;p.lookX=-.61;p.lookY=-.27;
    } else {
      p.earL+=drowsy*.28;p.earR+=drowsy*.31;p.nod+=drowsy*.13;
      p.alert-=drowsy*.85;p.squash+=drowsy*.058;
    }
    if(!active(state)&&!flight) {
      reply.apply(p,t,visible);
      if(scene){
        const phase=scene.kind==='nest'&&scene.length===Infinity
          ?Math.min(nestTime.rest,t-scene.start)/nestTime.end:(t-scene.start)/scene.length;
        performScene(p,scene.kind,phase,scene.side,scene.context,pulse);
      }
      if(scene?.wipe)watchWipe(p,scene,t);
      apply(p,gestureNow,t);
      const action=scene||gestureNow;
      if(!occupied&&!focus&&action&&mayRoam.has(action.kind||action.name)){
        const v=(t-action.start)/action.length;
        const arc=smooth(.12,.44,v)*smooth(.89,.52,v);
        p.roam=arc*(action.name==='hover'?82:action.kind==='coffee'?0:action.kind==='shadow'?19:56);
      }
    }
    if(near&&!scene&&!active(state)&&!reply.mode&&!(playing&&kind==='avert')) {
      p.turn+=.163*x;p.nod+=.112*y;p.lookX+=x;p.lookY+=y;
      p.alert+=.76*presence;p.joy+=.41*presence;
      p.earL-=.13*presence;p.earR-=.11*presence;
    }
    pressure.apply(p,t,active(state));
    // Limit elbow extension beside the player so the wrists clear its controls.
    if(occupied&&!flight){
      const ease=reach=>reach<=.39?reach:.39+.24*Math.tanh((reach-.39)/.24);
      p.left=ease(p.left);p.right=ease(p.right);
    }
    apply(p,blink,t);
    return p;
  }
  function tick(t) {
    // After a scene ends, let the joints settle and discard its deadline. New input can interrupt a live
    // scene.
    if(scene&&ended(scene,t)){
      if(scene.erased!==undefined)aside='erased';
      else if(scene.kind==='nest'&&scene.context.laid!=null)aside='tidy';
      scene=null;stir(t,.54);
    }
    if(scene?.kind==='coffee'&&!scene.served&&t-scene.start>=15.8){
      scene.served=true;aside='coffee';
    }
    if(gestureNow&&ended(gestureNow,t)){gestureNow=null;stir(t,.47);}
    if(ended(blink,t))blink=null;
    if(!reduced)watchTime(t);
    const target=compose(t);
    const attach=reduced||passProp(motion.pose,target);
    const pose=motion.advance(target,clamp(t-last,0,.13),reduced);
    if(attach){
      pose.prop=target.prop;pose.frame=target.frame;pose.side=target.side;pose.bedding=target.bedding;
    }
    last=t;
    let wait=Infinity;
    const resting=!lively()&&!flight&&!active(state)&&!scene&&!gestureNow&&!reply.mode&&
      !reduced&&t>=settle&&(!sleepy||t>since+2.9);
    if(!reduced) {
      if(scene?.kind==='nest'&&scene.length===Infinity&&t-scene.start>nestTime.rest+.53)wait=.41;
      else if(scene?.kind==='coffee'&&pose.outside>.999&&t-scene.start<11.6)wait=11.6-(t-scene.start);
      else if(scene||gestureNow||t<settle)wait=saver?1/30:1/60;
      else if(blink)wait=1/32;
      else if(reply.mode)wait=Math.max(saver?1/30:0,reply.wait(t));
      else if(lively())wait=saver?1/24:1/45;
      else if(active(state))wait=state==='processing'?1/28:1/30;
      else {
        const age=t-now;
        const phase=(age/5.64+.036*Math.sin(.55*age))%1;
        wait=phase>.74?Math.max(.095,(1-phase)*4.9):sleepy||saver?.24:.158;
        if(!sleepy)wait=Math.min(wait,Math.max(.012,nextBlink-t));
      }
    }
    const action=pressure.spinning(t)?'dizzy':reply.mode||scene?.kind||gestureNow?.name||blink?.name||(flight?'carried':sleepy?'asleep':active(state)?state:playing?kind:'idle');
    const hint=aside;aside=null;
    return {pose,wait,action,hint,resting};
  }
  return {update,point,rms,syncLyrics,press,tick,cue,signal,drag,erase,landed};
}
