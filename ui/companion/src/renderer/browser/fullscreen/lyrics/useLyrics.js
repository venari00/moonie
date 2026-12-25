import {useCallback,useEffect,useState} from 'react';
import {observeLyrics} from './lyricsRetry.mjs';

export const SPOTIFY_HOST='open.spotify.com';
const EMPTY=Object.freeze([]);
const SHOWABLE=new Set(['synced','plain','instrumental']);
// The native host supplies metadata for the selected Windows media session and checks whether it is eligible
// for lyrics.
export function useLyrics(source,active){
  const spotify=!!source&&source.sourceHost===SPOTIFY_HOST;
  const track=spotify?[source.id,source.generation,source.title,source.artist,Math.round(source.duration||0)].join('\u0001'):'';
  const [result,setResult]=useState({track:'',status:'loading',lines:EMPTY,plain:'',key:''});
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!active||!track)return;
    const [id,generation,title,artist]=track.split('\u0001');
    return observeLyrics(()=>window.electron.lyricsLookup({id,generation,title,artist}),reply=>{
      const status=['synced','plain','instrumental','notfound','error','unavailable','loading','limited'].includes(reply?.status)?reply.status:'error';
      setResult({track,status,lines:status==='synced'&&Array.isArray(reply.lines)?reply.lines:EMPTY,plain:status==='plain'?String(reply.plain||''):'',key:String(reply?.key||''),seconds:status==='limited'?reply.seconds:0});
    });
  },[track,active,attempt]);
  const retry=useCallback(()=>{setResult(old=>({...old,track:''}));setAttempt(n=>n+1);},[]);
  const current=result.track===track&&!!track;
  const status=current?result.status:'loading';
  return {
    eligible:spotify&&status!=='unavailable',
    available:SHOWABLE.has(status),
    status:status==='unavailable'?'notfound':status,
    lines:current?result.lines:EMPTY,
    plain:current?result.plain:'',
    seconds:current?result.seconds:0,
    trackKey:spotify?source.title+'\u0001'+source.artist:'',
    retry,
  };
}
