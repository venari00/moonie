import {rarity, seasonal, variant} from './cues.mjs';
import {sceneDuration} from './reactions.mjs';

// Keep one short-lived invitation and one special occasion. Do not queue background events during dictation.
const interval={
  hello:Infinity, notes:180, copy:190, typing:150, undo:220, code:600, tabs:600,
  charging:90, unplugged:180, parcel:240, delivered:110, rain:3600, storm:3600, cold:3600, heat:3600
};
const treats=['polish','moth','shadow','balance','scratch','roost','puppy','seam','pixel','knock','bonk'];
const pick=(random,list)=>list[Math.floor(random()*list.length)];
// Gestures that cross the dock or draw on the glass need free space beside the player.
const wide=new Set(['moth','shadow','catch','meteor','magus','coffee']);
export function drawing(sass,random){
  const roll=random();
  if(sass>.5&&roll<.18*sass)return 'questionGlass';
  if(roll<.32)return 'heartGlass';
  if(roll<.6)return 'moonGlass';
  if(roll<.8)return 'smileGlass';
  return 'kissGlass';
}
export function createDirector(start,random,now) {
  const recent=new Map();
  let slot,occasion,checkAt=start,calendarDay,lateDay,specialDay,notes=false,lastTrick;
  let lastShow=start-65,parcel=false,wasDark=false,goldDay;
  // Keep recent scene names in memory, not the tracks that prompted them.
  const chosen=new Map(),treated=[];
  function signal(trigger,t) {
    if(trigger==='leave'){
      notes=false;
      if(slot&&['notes','typing','copy','undo'].includes(slot.trigger))slot=null;
      return false;
    }
    if(trigger==='notes')notes=true;
    if(!Object.hasOwn(interval,trigger)||t<(recent.get(trigger)??-1))return false;
    const finish=trigger==='delivered'&&parcel;
    if(!finish&&slot&&slot.trigger!=='hello'&&trigger!=='delivered')return false;
    const earliest=t+(trigger==='hello'?.35:trigger==='notes'?.76:.16);
    const wait=finish||trigger==='hello'||trigger==='charging'?0:trigger==='notes'?5:28;
    slot={trigger,at:Math.max(earliest,lastShow+wait),expiry:t+(finish?9:6)};
    return true;
  }
  function calendar(t) {
    if(t<checkAt)return;
    checkAt=t+29;
    const date=now(),day=date.toDateString(),hour=date.getHours();
    wasDark=hour>=23||hour<6;
    const late=hour===3&&t-start>=14400&&lateDay!==day;
    if(late||calendarDay!==day){
      const kind=rarity(date,late?t-start:0,random);
      calendarDay=day;
      if(late)lateDay=day;
      if(kind)occasion={kind,expiry:t+1200};
    }
    if(!occasion&&hour<3&&day!==goldDay){
      goldDay=day;
      if(random()<.18)occasion={kind:'gold',expiry:t+1800};
    }
    if(day!==specialDay){
      const kind=seasonal(date);
      if(kind){
        specialDay=day;
        if(!occasion)occasion={kind,expiry:t+240};
      }
    }
  }
  function next(t,sass,free,quiet) {
    calendar(t);
    if(slot&&slot.expiry<t)slot=null;
    if(occasion&&occasion.expiry<t)occasion=null;
    if(!sass||!free)return;
    if(slot&&t>=slot.at) {
      const {trigger}=slot;
      slot=null;
      recent.set(trigger,t+interval[trigger]);
      if(trigger==='delivered')parcel=false;
      const key=trigger==='notes'?'question':trigger;
      if(!sceneDuration[key]||quiet&&trigger==='hello')return;
      if(trigger!=='hello'&&trigger!=='delivered'&&random()>.58+.56*sass)return;
      if(trigger==='parcel')parcel=true;
      lastShow=t;
      return {kind:key,context:trigger};
    }
    if(occasion&&!quiet&&t-lastShow>32){
      const {kind}=occasion;
      occasion=null;lastShow=t;
      return {kind,context:kind};
    }
  }
  function surprise(t,sass,quiet,crowded) {
    if(quiet||t-lastShow<67||random()>.13+.32*sass)return;
    const options=(notes?[...treats,'question','balance']:treats).filter(k=>!crowded||!wide.has(k));
    const fresh=options.filter(k=>!treated.includes(k));
    const kind=wasDark&&random()<.37?'sleepycap':!crowded&&random()<.245?drawing(sass,random):pick(random,fresh.length?fresh:options);
    if(kind===lastTrick)return;
    lastTrick=kind;lastShow=t;
    treated.push(kind);
    if(treated.length>4)treated.shift();
    return kind;
  }
  // For songs without a style, use the chosen scene as the caption category.
  function select(context,sass,energetic) {
    const kind=variant(context,sass,random,chosen.get(context),energetic);
    chosen.set(context,kind);
    return context==='groove'?{kind,context:kind}:{kind,context};
  }
  return {signal,next,surprise,select};
}
