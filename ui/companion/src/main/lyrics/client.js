'use strict';
const {parseLrc,cleanPlain}=require('./parse');
const {pickSearchResult}=require('./match');
const MAX_BODY=2*1024*1024;

class LyricsNetworkError extends Error{}
class LyricsCooldownError extends Error{
 constructor(delay){super('LRCLIB temporarily unavailable');this.delay=delay;}
}
// Use plain lyrics if the synchronized text contains no valid timestamps.
function fromRecord(row){
 const lines=typeof row?.syncedLyrics==='string'?parseLrc(row.syncedLyrics):[];
 if(lines.length)return {status:'synced',lines,plain:''};
 const plain=cleanPlain(row?.plainLyrics);
 if(plain)return {status:'plain',lines:[],plain};
 if(row?.instrumental===true)return {status:'instrumental',lines:[],plain:''};
 return {status:'notfound',lines:[],plain:''};
}
// The native host sends track metadata to LRCLIB. Inject the transport so tests can run without a network.
function createLrclibClient({fetch:fetcher,baseUrl='https://lrclib.net',userAgent,timeoutMs=8000,retryDelayMs=750,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 if(typeof fetcher!=='function'||!/^Moonie\/[\w.+-]+$/.test(String(userAgent)))throw Error('Invalid LRCLIB client configuration');
 async function request(pathname,params){
  const url=new URL(pathname,baseUrl);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,value);
  for(let attempt=0;;attempt++){
   const retry=attempt===0;let response;
   try{
    response=await fetcher(url.toString(),{method:'GET',headers:{'User-Agent':userAgent,Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(timeoutMs)});
   }catch(error){if(retry){await sleep(retryDelayMs);continue;}throw new LyricsNetworkError('LRCLIB unreachable',{cause:error});}
   if(response.status===429||response.status===503){
    // The host shares the retry deadline across lookups. The visible card runs the countdown.
    const delay=response.retryAfterMs;
    throw new LyricsCooldownError(Number.isFinite(delay)&&delay>0?delay:60000);
   }
   if(response.status===404)return null;
   if(response.status>=500&&retry){await sleep(retryDelayMs);continue;}
   if(!response.ok)throw new LyricsNetworkError('LRCLIB status '+response.status);
   if(Number(response.headers?.get?.('content-length'))>MAX_BODY)throw new LyricsNetworkError('LRCLIB response too large');
   let text;
   try{text=await response.text();}catch(error){if(retry){await sleep(retryDelayMs);continue;}throw new LyricsNetworkError('LRCLIB response interrupted',{cause:error});}
   if(text.length>MAX_BODY)throw new LyricsNetworkError('LRCLIB response too large');
   try{return JSON.parse(text);}catch{throw new LyricsNetworkError('LRCLIB response is not JSON');}
  }
 }
 async function lookup({title,artist,album,duration}){
  const seconds=Number.isFinite(duration)&&duration>0?Math.round(duration):0;
  if(seconds){
   const exact=await request('/api/get',{artist_name:artist,track_name:title,...(album?{album_name:album}:{}),duration:String(seconds)});
   if(exact&&typeof exact==='object'&&!Array.isArray(exact))return fromRecord(exact);
  }
  const results=await request('/api/search',{track_name:title,artist_name:artist});
  const best=pickSearchResult(results,{title,artist,duration:seconds});
  return best?fromRecord(best):{status:'notfound',lines:[],plain:''};
 }
 return {lookup};
}
module.exports={createLrclibClient,fromRecord,LyricsNetworkError,LyricsCooldownError};
