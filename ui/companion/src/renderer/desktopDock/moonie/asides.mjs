import {work} from './lines/work.mjs';
import {screen} from './lines/screen.mjs';
import {music} from './lines/music.mjs';
import {habits} from './lines/habits.mjs';
import {visits} from './lines/visits.mjs';

// Use local caption categories. Do not include titles, URLs, notes, lyrics or dictated text.
export const lines=Object.freeze({...work,...screen,...music,...habits,...visits});
function choose(pool,sassiness,random,seen) {
  const tier=sassiness>=75?2:sassiness>=40?1:0;
  const eligible=pool.map((_,i)=>i).filter(i=>pool[i][0]<=tier);
  let options=eligible.filter(i=>!seen.has(i));
  if(!options.length){
    // Avoid repeating the previous line when a new round starts, including after a slider change.
    const last=Array.from(seen).at(-1);
    seen.clear();
    options=eligible.filter(i=>i!==last||eligible.length===1);
  }
  const tone=tier===2&&random()<(sassiness-57)/48?2:
    tier>=1&&random()<.56?1:0;
  const preferred=options.filter(i=>pool[i][0]===tone);
  const draw=preferred.length?preferred:options;
  const index=draw[Math.floor(random()*draw.length)];
  seen.add(index);
  return pool[index];
}

export function asideFor(hint,sassiness,random=Math.random,history) {
  if(typeof hint!=='string'||!Object.hasOwn(lines,hint)||!Number.isFinite(sassiness)||
    sassiness<12||hint==='avert'&&sassiness<70)return '';
  if(random()>.08+.5*(sassiness/100)**1.3)return '';
  const seen=history?.get(hint)||new Set();
  const line=choose(lines[hint],sassiness,random,seen)[1];
  history?.set(hint,seen);
  return line;
}

export function createAsides(element,random=Math.random) {
  // Keep bounded row indices in memory for this session only.
  const history=new Map();
  let after=0,timer=0,last='';
  const clear=()=>{
    clearTimeout(timer);timer=0;element.hidden=true;element.textContent='';
  };
  function suggest(hint,state,now) {
    const {preferences:p}=state;
    if(!hint||now<after||!p.asides||!p.companion||state.fullscreen||state.reduced||
      state.dictation!=='idle'||state.compact&&!state.playerOpen)return;
    if(hint===last&&random()>.45)return;
    const line=asideFor(hint,p.sassiness,random,history);
    if(!line)return;
    after=now+132+random()*164;last=hint;
    element.textContent=line;element.hidden=false;
    timer=setTimeout(clear,4600);
  }
  return {suggest,clear};
}
