import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {activeIndexAt,gapAt,nextChangeAt,sameGap} from './lyricsTimeline.mjs';

// Interpolate from the last position sample while playback runs. Schedule one timer for the next line start or
// stamped end; a pause needs none.
export function useLyricClock(source,lines,enabled){
  const sample=useRef({position:0,at:0,playing:false,duration:0});
  const [epoch,setEpoch]=useState(0);
  useLayoutEffect(()=>{
    sample.current={position:source?.position||0,at:performance.now(),playing:!!source?.playing,duration:source?.duration||0};
  },[source]);
  const clock=useMemo(()=>({
    position(){
      const s=sample.current,value=s.position+(s.playing?(performance.now()-s.at)/1000:0);
      return Math.max(0,s.duration>0?Math.min(s.duration,value):value);
    },
    playing:()=>sample.current.playing,
    // Show the seek immediately; the next media sample confirms its position.
    jump(position){sample.current={...sample.current,position,at:performance.now()};setEpoch(value=>value+1);},
  }),[]);
  const [active,setActive]=useState({index:-1,gap:null});
  useEffect(()=>{
    if(!enabled||!lines.length){setActive(old=>old.index===-1&&!old.gap?old:{index:-1,gap:null});return;}
    let timer=0;
    const tick=()=>{
      const position=clock.position(),index=activeIndexAt(lines,position),gap=gapAt(lines,position,index);
      setActive(old=>old.index===index&&sameGap(old.gap,gap)?old:{index,gap});
      const next=clock.playing()?nextChangeAt(lines,position,index):Infinity;
      if(Number.isFinite(next))timer=setTimeout(tick,Math.max(16,(next-position)*1000+4));
    };
    tick();
    return ()=>clearTimeout(timer);
  },[enabled,lines,clock,source,epoch]);
  return {activeIndex:active.index,gap:active.gap,clock};
}
