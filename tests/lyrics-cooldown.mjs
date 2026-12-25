import assert from 'node:assert/strict';
import {createLyrics} from '../ui/host/lyrics.js';
import {observeLyrics} from '../ui/companion/src/renderer/browser/fullscreen/lyrics/lyricsRetry.mjs';

const track={id:'1',generation:'1',title:'Synthetic',artist:'Example',album:'Fixture',duration:180};
const changed={...track,id:'2',title:'Another synthetic title'};
const record={plainLyrics:'[synthetic placeholder]'};
let cached=null,calls=[],reply={status:429,body:'',retryAfterMs:3000};
let current=track;
const invoke=async(name,...args)=>{
  calls.push([name,...args]);
  if(name==='lyrics-track')return args[0].id===current.id?current:null;
  if(name==='lyrics-cached')return cached;
  if(name==='lyrics-keep'){cached=args[1];return true;}
  if(name==='lyrics-http')return reply;
  throw Error(name);
};
const lyrics=createLyrics(invoke);
const failed=await lyrics(track);
assert.equal(failed.status,'limited');
assert.ok(failed.retryAt>Date.now());
assert.equal(calls.filter(c=>c[0]==='lyrics-http').length,1);
assert.equal(cached,null,'rate-limited results are not cached');
current=changed;calls=[];
reply={status:503,body:'',retryAfterMs:2250};
assert.equal((await lyrics(changed)).status,'limited');
assert.equal(calls.filter(c=>c[0]==='lyrics-http').length,1,'no fallback or generic retry');
assert.equal(cached,null);
assert.equal((await lyrics(track)).status,'unavailable','stale identity is refused before lookup');

reply={status:200,body:JSON.stringify(record)};
const recovered=await lyrics(changed);
assert.equal(recovered.status,'plain');
assert.ok(cached,'real results are cached');

let clock=10000,serial=0,timers=new Map(),updates=[],lookups=0;
const time={
  now:()=>clock,
  schedule:(fn,delay)=>{timers.set(++serial,{fn,at:clock+delay});return serial;},
  cancel:id=>timers.delete(id),
};
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
async function tick(ms){
  clock+=ms;
  const due=[...timers].filter(([,v])=>v.at<=clock);
  for(const [id,item] of due){timers.delete(id);item.fn();}
  await settle();
}
const stop=observeLyrics(async()=>++lookups===1?{status:'limited',retryAt:clock+2250}:{status:'plain',plain:'placeholder'},
  r=>updates.push(r),time);
await settle();
assert.deepEqual(updates.map(r=>r.seconds),[3]);
await tick(250);assert.equal(updates.at(-1).seconds,2);
await tick(1000);assert.equal(updates.at(-1).seconds,1);
assert.equal(lookups,1);
await tick(1000);assert.equal(lookups,2);assert.equal(updates.at(-1).status,'plain');
stop();

let oldCalls=0;
const fold=observeLyrics(async()=>{oldCalls++;return{status:'limited',retryAt:clock+1000};},()=>{},time);
await settle();fold();
await tick(2000);
assert.equal(oldCalls,1,'fold or track change cancels the scheduled retry');
let resolveLate;
const leave=observeLyrics(()=>new Promise(r=>resolveLate=r),()=>{throw Error('stale response drew the card')},time);
leave();resolveLate({status:'limited',retryAt:clock+1000});await settle();assert.equal(timers.size,0);
console.log('PASS: Moonie lyrics bridge cooldown, 429/503, no cache pollution, stale track, countdown, retry, cancellation');
