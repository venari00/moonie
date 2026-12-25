import assert from 'node:assert/strict';
import {createGenres, pickGenre} from '../ui/host/genre.js';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {pickSearchResult}=require('../ui/companion/src/main/lyrics/match.js');
const originalSet=globalThis.setTimeout, originalClear=globalThis.clearTimeout;
let serial=0, timers=new Map();
globalThis.setTimeout=(f,ms)=>{assert.equal(ms,3000);timers.set(++serial,f);return serial};
globalThis.clearTimeout=id=>timers.delete(id);
const settle=async()=>{for(let i=0;i<12;i++) await Promise.resolve();};
async function tick(){const pending=[...timers.values()];timers.clear();pending.forEach(f=>f());await settle();}
const track={id:'1',title:'Rain',artist:'Example',duration:180,playing:true};
const row={kind:'song',trackName:track.title,artistName:track.artist,primaryGenreName:'Rock'};
let calls=[], changed=0;
const reply={status:200,body:JSON.stringify({results:[row]})};
let responder=async name=>({'genre-track':track,'genre-cached':null,'genre-http':reply,'genre-keep':true})[name];
const known=createGenres(async(name,...args)=>{calls.push([name,...args]);return responder(name)},()=>changed++);
try{
  assert.equal(known(track),track); await tick(); assert.equal(calls.length,0);
  known(track,true); known(track,false); await tick(); assert.equal(calls.length,0);
  known(track,true); await tick(); assert.deepEqual(calls.map(c=>c[0]),['genre-track','genre-cached','genre-http','genre-keep']);
  assert.equal(changed,1); assert.equal(known(track,true).genre,'Rock');
  assert.equal(known(track,false).genre,undefined); await tick(); assert.equal(calls.length,4);
  calls=[]; let release; responder=async name=>name==='genre-track'?track:name==='genre-cached'?new Promise(r=>release=r):reply;
  known(track,true); await tick(); assert.deepEqual(calls.map(c=>c[0]),['genre-track','genre-cached']); known(track,false); release(null); await settle(); assert.equal(calls.length,2);
  calls=[]; responder=async name=>name==='genre-track'?track:name==='genre-cached'?JSON.stringify({expires:Date.now()+100000,genre:'Jazz'}):reply;
  known(track,true); await tick(); assert.deepEqual(calls.map(c=>c[0]),['genre-track','genre-cached']); assert.equal(known(track,true).genre,'Jazz');
  known(track,false); calls=[]; known(track,true); known({...track,playing:false},true); await tick(); assert.equal(calls.length,0);
  assert.equal(pickGenre([row],track),'Rock');
  const exact={trackName:'Rain',artistName:'Example',duration:180,plainLyrics:'placeholder'};
  const near={trackName:'Rainbow',artistName:'Example',duration:181,syncedLyrics:'[00:00.00] placeholder'};
  assert.equal(pickSearchResult([near,exact],track),exact);
  console.log('PASS: genre consent, cancellation, warm cache, identity, pause, exact-title lyrics ranking');
}finally{globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;}
