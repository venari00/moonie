import {useEffect,useRef,useState} from 'react';

const time=value=>Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0');
export function MediaSeek({source,t,active=true}){
  const [clock,setClock]=useState(Date.now),[preview,setPreview]=useState(null);
  const drag=useRef(null),scrubFrame=useRef(0),scrubX=useRef(0),fallback=useRef(null),sample=useRef({source,at:Date.now()});
  useEffect(()=>{
    sample.current={source,at:Date.now()};setClock(Date.now());
    if(!source.playing||!active)return;
    const timer=setInterval(()=>setClock(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[source,active]);
  useEffect(()=>()=>{if(scrubFrame.current)cancelAnimationFrame(scrubFrame.current);fallback.current?.();},[]);
  const duration=source.duration;
  if(!(duration>0))return null;
  const cap=source.capabilities,seek=cap.includes('seek');
  const clamp=value=>Math.max(0,Math.min(duration,value));
  const position=preview??clamp((source.position||0)+(source.playing?Math.max(0,clock-sample.current.at)/1000:0));
  const command=(action,value)=>window.electron.nowPlayingAction({id:source.id,generation:source.generation,action,value});
  const atX=(clientX,box)=>box?.width?clamp((clientX-box.left)*duration/box.width):0;
  function begin(e){
    if(!seek||e.button!==0)return;
    const element=e.currentTarget, pointer=e.pointerId, rect=element.getBoundingClientRect();
    drag.current={pointer,rect};element.setPointerCapture(pointer);setPreview(atX(e.clientX,rect));
    function release(event){
      if(event.pointerId!==pointer||drag.current?.pointer!==pointer)return;
      if(scrubFrame.current){cancelAnimationFrame(scrubFrame.current);scrubFrame.current=0;}
      const finalRect=element.getBoundingClientRect();
      drag.current=null;fallback.current?.();setPreview(null);
      if(event.type==='pointerup'&&finalRect.width)void command('seek',atX(event.clientX,finalRect));
    }
    function blur(){if(scrubFrame.current){cancelAnimationFrame(scrubFrame.current);scrubFrame.current=0;}drag.current=null;setPreview(null);fallback.current?.();}
    window.addEventListener('pointerup',release,true);window.addEventListener('pointercancel',release,true);window.addEventListener('blur',blur);
    fallback.current=()=>{window.removeEventListener('pointerup',release,true);window.removeEventListener('pointercancel',release,true);window.removeEventListener('blur',blur);fallback.current=null;};
  }
  function key(e){
    if(!seek)return;
    const values={ArrowLeft:position-5,ArrowRight:position+5,PageUp:position+30,PageDown:position-30,Home:0,End:duration};
    if(!Object.hasOwn(values,e.key))return;
    e.preventDefault();e.stopPropagation();void command('seek',clamp(values[e.key]));
  }
  const skip=(action,glyph,label)=>cap.includes(action)&&<button className="skip" aria-label={t(label)} onClick={()=>command(action)}><span className="mi" aria-hidden="true">{glyph}</span></button>;
  if(!seek&&!cap.includes('backward')&&!cap.includes('forward'))return null;
  const ratio=Math.max(0,Math.min(1,position/duration));
  const pct=(100*ratio)+'%';
  return <div className="np-seek">{skip('backward','\uE059','Back 10 seconds')}<span className="np-time">{time(position)}</span>
    {seek&&<div className={'np-track'+(preview===null?'':' drag')} role="slider" tabIndex={0} aria-label={t('Seek')} aria-valuemin={0} aria-valuemax={Math.ceil(duration)} aria-valuenow={Math.floor(position)} aria-valuetext={t('{p} of {d}',{p:time(position),d:time(duration)})}
      onPointerDown={begin} onPointerMove={e=>{if(drag.current?.pointer!==e.pointerId)return;scrubX.current=e.clientX;if(!scrubFrame.current)scrubFrame.current=requestAnimationFrame(()=>{scrubFrame.current=0;if(drag.current)setPreview(atX(scrubX.current,drag.current.rect));});}} onKeyDown={key}>
      <i style={{transform:`scaleX(${ratio})`}}/><b style={{left:pct}}/></div>}
    <span className="np-time">{time(duration)}</span>{skip('forward','\uE056','Forward 10 seconds')}</div>;
}
