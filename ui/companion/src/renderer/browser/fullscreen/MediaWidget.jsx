import {useCallback,useEffect,useRef,useState} from 'react';
import {Icon,Fav} from './WidgetIcons';
import {MediaSeek} from './MediaSeek';
import {LyricsPanel} from './lyrics/LyricsPanel';
import {LyricsLines} from './lyrics/LyricsLines';
import {useLyricClock} from './lyrics/useLyricClock';
import './mediaWidget.css';

function MediaVolume({source,command,t}) {
  const volume=source.muted?0:Math.round((source.volume??1)*100);
  const [pending,setPending]=useState(null), revision=useRef(0), target=useRef(null), expiry=useRef(null);
  const sticky=useRef({volume:false,mute:false,level:100,muted:false});
  useEffect(()=>{
    if(volume===target.current){clearTimeout(expiry.current);target.current=null;setPending(null);}
  },[volume]);
  useEffect(()=>()=>{++revision.current;clearTimeout(expiry.current);},[]);
  const liveVolume=source.capabilities.includes('volume'),liveMute=source.capabilities.includes('mute');
  if(liveVolume||liveMute){sticky.current={volume:liveVolume,mute:liveMute,level:volume,muted:!!source.muted};}
  const hasVolume=liveVolume||sticky.current.volume,mute=liveMute||sticky.current.mute;
  if(!hasVolume&&!mute)return null;
  const shownVolume=liveVolume||liveMute?volume:sticky.current.level;
  const shownMuted=liveVolume||liveMute?!!source.muted:sticky.current.muted;
  async function change(value){
    const serial=++revision.current;
    clearTimeout(expiry.current);
    target.current=value;setPending(value);
    expiry.current=setTimeout(()=>{if(serial===revision.current){target.current=null;setPending(null);}},1600);
    let ok=false;
    try{ok=await command('volume',value/100);}catch{}
    if(!ok&&serial===revision.current){clearTimeout(expiry.current);target.current=null;setPending(null);}
  }
  return <div className="np-volume">
    {mute?<button type="button" className="vol" aria-label={t(shownMuted?'Unmute':'Mute')} onClick={()=>command('mute')}><Icon name="speaker"/></button>:
      <span className="vol-icon" aria-hidden="true"><Icon name="speaker"/></span>}
    {hasVolume&&<input type="range" min="0" max="100" step="1" value={pending??shownVolume}
      aria-label={t('Volume')} onChange={event=>void change(Number(event.target.value))}/>}
  </div>;
}

// Restart the title scroll when its text changes, not on playback updates.
function useTitleScroll(text,reduced,active){
  const box=useRef(null),inner=useRef(null);
  useEffect(()=>{
    const title=box.current,span=inner.current;
    if(!title||!span)return;
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0,animation=null,key='';
    const update=()=>{
      frame=0;
      const distance=Math.max(0,span.scrollWidth-title.clientWidth),animate=active&&!reduced&&!motion.matches&&distance>2;
      const next=distance+':'+animate;if(next===key)return;key=next;
      animation?.cancel();animation=null;title.toggleAttribute('data-scrolling',animate);
      if(!animate)return;
      const travel=Math.max(2000,distance/24*1000),duration=travel*2+4000;
      animation=span.animate([
        {transform:'translateX(0)',offset:0},{transform:'translateX(0)',offset:2000/duration},
        {transform:`translateX(-${distance}px)`,offset:(2000+travel)/duration},
        {transform:`translateX(-${distance}px)`,offset:(4000+travel)/duration},{transform:'translateX(0)',offset:1},
      ],{duration,iterations:Infinity,easing:'linear'});
    };
    const schedule=()=>{if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    const observer=new ResizeObserver(schedule);observer.observe(title);observer.observe(span);
    motion.addEventListener('change',schedule);
    void document.fonts?.ready.then(schedule);
    schedule();
    return ()=>{observer.disconnect();motion.removeEventListener('change',schedule);cancelAnimationFrame(frame);animation?.cancel();title.removeAttribute('data-scrolling');};
  },[text,reduced,active]);
  return [box,inner];
}

export function EmptyMediaWidget({t}) {
  return <div className="empty media-empty"><span className="glass">{t('Nothing playing')}</span></div>;
}

export function MediaWidget({source,t,lyrics,open=false,onToggle,reduced=false,instantOpen=false,active=true}) {
  const api=window.electron;
  const command=(action,value)=>api.nowPlayingAction({id:source.id,generation:source.generation,action,value});
  const play=source.playing?'pause':'play', identity=source.id+':'+source.generation;
  const synced=open&&lyrics?.status==='synced';
  const {activeIndex,gap,clock}=useLyricClock(source,synced?lyrics.lines:EMPTY_LINES,synced);
  const seekable=source.capabilities.includes('seek')&&source.duration>0;
  const [titleBox,titleText]=useTitleScroll(source.title,reduced,active);
  const onSeek=useCallback(position=>{clock.jump(position);void command('seek',Math.max(0,Math.min(source.duration,position)));},
    [clock,source.id,source.generation,source.duration]);
  function choose(event){
    const {left,bottom}=event.currentTarget.getBoundingClientRect();
    void api.openNowPlayingSources({x:left,y:bottom}).catch(()=>{});
  }
  const glyph=lyrics?.eligible&&(open||lyrics.available)?<button type="button" className="np-lyrics" data-on={open||undefined} aria-pressed={open}
    aria-label={t(open?'Hide lyrics':'Show lyrics')} title={t(open?'Hide lyrics':'Show lyrics')}
    // Blur a focused glyph before a pointer click so it does not keep the keyboard focus ring.
    onPointerDown={event=>{if(document.activeElement===event.currentTarget)event.currentTarget.blur();}} onClick={()=>onToggle?.(!open)}><Icon name="lyrics"/></button>:null;
  const pinned=source.pinned===true;
  const pin=typeof api.nowPlayingPin==='function'?<button type="button" className="np-pin" data-on={pinned||undefined} aria-pressed={pinned}
    aria-label={t('Keep this source')} title={t(pinned?"Kept: other media won't take over":'Keep this source')}
    onClick={()=>void api.nowPlayingPin(!pinned,{id:source.id,generation:source.generation}).catch(()=>{})}><Icon name="pushpin"/></button>:null;
  return <><LyricsPanel open={open} pin={pin} onToggle={next=>onToggle?.(next)} artwork={source.artwork} trackKey={lyrics?.trackKey||identity} reduced={reduced||instantOpen} t={t}
    meta={<div className="np-meta">
      <button type="button" ref={titleBox} className="np-title np-source" aria-haspopup="menu" title={t('Choose media source')}
        aria-label={t('Choose media source for {title}',{title:source.title})} onClick={choose}><span ref={titleText} className="np-title-scroll">{source.title}</span></button>
      <div className="np-sub">{source.sourceHost&&<Fav url={'https://'+source.sourceHost} label={source.sourceHost}/>}<span>{source.artist||source.source}</span></div>
    </div>}
    glyph={glyph}
    controls={<div className="np-ctl">
      <MediaVolume key={identity} {...{source,command,t}}/>
      {[['previous','prev','Previous'],[play,play,source.playing?'Pause':'Play'],['next','next','Next track']].filter(([action])=>source.capabilities.includes(action))
        .map(([action,icon,label])=><button type="button" key={icon} className={action===play?'play':''} aria-label={t(label)} onClick={()=>command(action)}><Icon name={icon}/></button>)}
    </div>}
    seek={<MediaSeek key={identity} {...{source,t,active}}/>}
    lyrics={lyrics?.eligible?<LyricsLines status={lyrics.status} lines={lyrics.lines} plain={lyrics.plain} activeIndex={activeIndex} gap={gap} clock={clock} playing={source.playing}
      onSeek={seekable&&synced?onSeek:null} onRetry={lyrics.retry} seconds={lyrics.seconds} trackKey={lyrics.trackKey} reduced={reduced} t={t}/>:null}/></>;
}
const EMPTY_LINES=Object.freeze([]);
