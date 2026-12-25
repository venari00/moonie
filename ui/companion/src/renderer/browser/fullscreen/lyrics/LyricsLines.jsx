import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {INTRO_GAP,LINE_GAP,formatTime} from './lyricsTimeline.mjs';
import {springScroll,springState} from './lyricsScroll.mjs';
import './lyricsLines.css';

const EMPTY_LINES=Object.freeze([]);
const ACTIVE_ANCHOR_RATIO=0.32;
const USER_SCROLL_IDLE_MS=3000;
const TRACK_FADE_OUT_MS=180;
const DRAG_THRESHOLD_PX=6;

function clamp(value,min,max){
  return value<min?min:value>max?max:value;
}

function defaultTranslate(key,vars){
  if(!vars)return key;
  return String(key).replace(/\{(\w+)\}/g,(_,name)=>(vars[name]==null?'':String(vars[name])));
}

function distToAttr(distance){
  if(distance===0)return '0';
  if(distance===1)return '1';
  if(distance===2)return '2';
  if(distance>=3)return '3+';
  if(distance===-1)return '-1';
  if(distance===-2)return '-2';
  return '-3+';
}

function computeLineDistance(lineIndex,activeIndex,gap){
  if(gap){
    return lineIndex<=gap.after?lineIndex-gap.after-1:lineIndex-gap.after;
  }
  if(activeIndex<0)return lineIndex+1;
  return lineIndex-activeIndex;
}

function buildSlots(lines,gap){
  if(!lines.length)return [];
  const slots=[];
  if(lines[0].t>INTRO_GAP||(gap&&gap.after===-1)){
    slots.push({kind:'gap',key:'gap:-1',after:-1});
  }
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    slots.push({kind:'line',key:`line:${i}:${line.t}`,index:i,line});
    const next=lines[i+1];
    const hasMarkedGap=next&&Number.isFinite(line.end)&&next.t-line.end>=LINE_GAP;
    if(hasMarkedGap||(gap&&gap.after===i)){
      slots.push({kind:'gap',key:`gap:${i}`,after:i});
    }
  }
  return slots;
}

export function LyricsLines({
  status='notfound',
  lines=EMPTY_LINES,
  plain='',
  activeIndex=-1,
  gap=null,
  clock=null,
  playing=false,
  onSeek=null,
  onRetry=null,
  seconds=0,
  trackKey='',
  reduced=false,
  t,
}){
  const tr=t||defaultTranslate;
  const rootRef=useRef(null);
  const viewportRef=useRef(null);
  const trackRef=useRef(null);
  const slotElsRef=useRef(new Map());
  const dotElsRef=useRef(new Map());

  const userScrollRef=useRef(false);
  const translateYRef=useRef(0);
  const idleTimerRef=useRef(0);
  const noTransRafRef=useRef(0);
  const scrollMotionRef=useRef(null);
  const suppressClickRef=useRef(false);
  const pointerRef=useRef({down:false,id:null,startY:0,lastY:0,moved:false});
  const needsInstantJumpRef=useRef(true);

  /* Fade on track changes only: 180ms out and 260ms in. */
  const liveSnapshot={status,lines,plain,activeIndex,gap,trackKey,seconds};
  const committedSnapshotRef=useRef(liveSnapshot);
  const prevTrackKeyRef=useRef(trackKey);
  const prevStatusRef=useRef(status);
  const [fadeState,setFadeState]=useState({phase:'idle',frozen:null});
  const fadeTimerRef=useRef(0);
  const fadeRafRef=useRef(0);

  useLayoutEffect(()=>{
    const prevKey=prevTrackKeyRef.current;
    const prevStatus=prevStatusRef.current;
    const prevSnapshot=committedSnapshotRef.current;
    prevTrackKeyRef.current=trackKey;
    prevStatusRef.current=status;

    const clearFadeTimers=()=>{
      if(fadeTimerRef.current){clearTimeout(fadeTimerRef.current);fadeTimerRef.current=0;}
      if(fadeRafRef.current){cancelAnimationFrame(fadeRafRef.current);fadeRafRef.current=0;}
    };

    if(reduced){
      clearFadeTimers();
      if(prevKey!==trackKey||prevStatus!==status)needsInstantJumpRef.current=true;
      setFadeState(old=>old.phase==='idle'&&!old.frozen?old:{phase:'idle',frozen:null});
      return;
    }

    if(prevKey&&trackKey&&prevKey!==trackKey){
      clearFadeTimers();
      needsInstantJumpRef.current=true;
      setFadeState(old=>({phase:'out',frozen:old.frozen||prevSnapshot}));
      fadeTimerRef.current=setTimeout(()=>{
        fadeTimerRef.current=0;
        needsInstantJumpRef.current=true;
        setFadeState({phase:'enter',frozen:null});
        fadeRafRef.current=requestAnimationFrame(()=>{
          fadeRafRef.current=requestAnimationFrame(()=>{
            fadeRafRef.current=0;
            setFadeState({phase:'idle',frozen:null});
          });
        });
      },TRACK_FADE_OUT_MS);
      return;
    }

    if(prevStatus==='loading'&&status!=='loading'){
      clearFadeTimers();
      needsInstantJumpRef.current=true;
      setFadeState({phase:'enter',frozen:null});
      fadeRafRef.current=requestAnimationFrame(()=>{
        fadeRafRef.current=requestAnimationFrame(()=>{
          fadeRafRef.current=0;
          setFadeState({phase:'idle',frozen:null});
        });
      });
    }else if(prevStatus!==status&&status==='synced'){
      needsInstantJumpRef.current=true;
    }
  },[trackKey,status,reduced]);

  // Freeze the outgoing view on the first render after a track change. Waiting for the layout effect lets the
  // loading state remount the viewport at y=0.
  const trackSwitching=!reduced&&!!prevTrackKeyRef.current&&!!trackKey&&prevTrackKeyRef.current!==trackKey;
  const fadePhase=trackSwitching?'out':fadeState.phase;
  const shown=fadeState.phase==='out'&&fadeState.frozen?fadeState.frozen:trackSwitching?committedSnapshotRef.current:liveSnapshot;
  const shownStatus=shown.status;
  const shownLines=shown.lines||EMPTY_LINES;
  const shownGap=shown.gap||null;
  const shownActiveIndex=shown.activeIndex;
  const prevShownLinesRef=useRef(shownLines);
  if(prevShownLinesRef.current!==shownLines){
    prevShownLinesRef.current=shownLines;
    if(fadePhase!=='out')needsInstantJumpRef.current=true;
  }

  useLayoutEffect(()=>{
    if(!fadeState.frozen&&!trackSwitching)committedSnapshotRef.current=liveSnapshot;
  });

  useEffect(()=>()=>{
    if(fadeTimerRef.current)clearTimeout(fadeTimerRef.current);
    if(fadeRafRef.current)cancelAnimationFrame(fadeRafRef.current);
    if(idleTimerRef.current)clearTimeout(idleTimerRef.current);
    if(noTransRafRef.current)cancelAnimationFrame(noTransRafRef.current);
  },[]);

  const slots=useMemo(
    ()=>(shownStatus==='synced'?buildSlots(shownLines,shownGap):EMPTY_LINES),
    [shownStatus,shownLines,shownGap?.after]
  );

  const activeTargetKey=useMemo(()=>{
    if(shownStatus!=='synced'||!shownLines.length)return '';
    if(shownGap)return `gap:${shownGap.after}`;
    const idx=shownActiveIndex>=0?clamp(shownActiveIndex,0,shownLines.length-1):0;
    return `line:${idx}:${shownLines[idx].t}`;
  },[shownStatus,shownLines,shownActiveIndex,shownGap?.after]);

  const activeTargetKeyRef=useRef(activeTargetKey);
  activeTargetKeyRef.current=activeTargetKey;

  const computeTargetY=useCallback((key)=>{
    const vp=viewportRef.current;
    if(!vp)return 0;
    const targetEl=slotElsRef.current.get(key);
    if(!targetEl)return 0;
    const anchorY=vp.clientHeight*ACTIVE_ANCHOR_RATIO;
    return Math.round((anchorY-targetEl.offsetTop)*100)/100;
  },[]);

  const getScrollBounds=useCallback(()=>{
    const vp=viewportRef.current;
    const track=trackRef.current;
    if(!vp||!track||!slots.length)return {minY:0,maxY:0};
    const firstEl=slotElsRef.current.get(slots[0].key);
    const vh=vp.clientHeight;
    const maxY=vh*ACTIVE_ANCHOR_RATIO-(firstEl?firstEl.offsetTop:0);
    const minY=Math.min(maxY,vh*0.68-track.scrollHeight);
    return {minY,maxY};
  },[slots]);

  const stopScrollMotion=useCallback(()=>{
    const motion=scrollMotionRef.current;
    if(!motion)return null;
    scrollMotionRef.current=null;
    const elapsed=Number(motion.animation.currentTime);
    const state=motion.animation.playState==='finished'||!Number.isFinite(elapsed)
      ?{offset:0,velocity:0}
      :springState(motion.from-motion.to,motion.velocity,Math.min(elapsed,motion.durationMs)/1000);
    motion.animation.cancel();
    return {position:motion.to+state.offset,velocity:state.velocity};
  },[]);

  const applyTrackTransform=useCallback((y,instant)=>{
    const track=trackRef.current;
    if(!track)return;
    const current=stopScrollMotion();
    const from=current?current.position:translateYRef.current;
    translateYRef.current=y;
    if(instant||reduced){
      track.classList.add('ll-no-transition');
      track.style.transform=`translate3d(0, ${y}px, 0)`;
      if(noTransRafRef.current)cancelAnimationFrame(noTransRafRef.current);
      if(!userScrollRef.current&&!pointerRef.current.down){
        noTransRafRef.current=requestAnimationFrame(()=>{
          noTransRafRef.current=0;
          if(trackRef.current&&!userScrollRef.current&&!pointerRef.current.down){
            trackRef.current.classList.remove('ll-no-transition');
          }
        });
      }
    }else{
      track.classList.remove('ll-no-transition');
      track.style.transform=`translate3d(0, ${y}px, 0)`;
      // Carry the current velocity into the next scroll target.
      const motion=typeof track.animate==='function'?springScroll(from,y,current?current.velocity:0):null;
      if(!motion)return;
      const animation=track.animate(motion.positions.map(p=>({transform:`translate3d(0, ${p}px, 0)`})),{duration:motion.durationMs,easing:'linear'});
      const entry={animation,from,to:y,velocity:current?current.velocity:0,durationMs:motion.durationMs};
      scrollMotionRef.current=entry;
      animation.onfinish=()=>{if(scrollMotionRef.current===entry)scrollMotionRef.current=null;};
    }
  },[reduced,stopScrollMotion]);

  const exitUserScroll=useCallback((instant)=>{
    if(idleTimerRef.current){
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current=0;
    }
    if(!userScrollRef.current)return;
    userScrollRef.current=false;
    if(rootRef.current)delete rootRef.current.dataset.userScroll;
    if(trackRef.current)trackRef.current.classList.remove('ll-no-transition');
    if(activeTargetKeyRef.current){
      applyTrackTransform(computeTargetY(activeTargetKeyRef.current),!!instant);
    }
  },[applyTrackTransform,computeTargetY]);

  const resetUserScrollTimer=useCallback(()=>{
    if(idleTimerRef.current)clearTimeout(idleTimerRef.current);
    idleTimerRef.current=setTimeout(()=>{
      idleTimerRef.current=0;
      if(pointerRef.current.down){
        resetUserScrollTimer();
        return;
      }
      exitUserScroll(false);
    },USER_SCROLL_IDLE_MS);
  },[exitUserScroll]);

  const enterUserScroll=useCallback(()=>{
    const root=rootRef.current;
    const track=trackRef.current;
    if(!root||!track)return;
    if(!userScrollRef.current){
      const current=stopScrollMotion();
      const mat=current?null:window.getComputedStyle(track).transform;
      if(current)translateYRef.current=current.position;
      else if(mat&&mat!=='none'&&typeof window.DOMMatrixReadOnly==='function'){
        const parsed=new window.DOMMatrixReadOnly(mat);
        if(Number.isFinite(parsed.m42))translateYRef.current=parsed.m42;
      }
      userScrollRef.current=true;
      root.dataset.userScroll='true';
      track.classList.add('ll-no-transition');
      track.style.transform=`translate3d(0, ${translateYRef.current}px, 0)`;
    }
    resetUserScrollTimer();
  },[resetUserScrollTimer,stopScrollMotion]);

  useLayoutEffect(()=>{
    if(shownStatus!=='synced'||!activeTargetKey||fadePhase==='out')return;
    if(needsInstantJumpRef.current){
      needsInstantJumpRef.current=false;
      if(userScrollRef.current){
        userScrollRef.current=false;
        if(rootRef.current)delete rootRef.current.dataset.userScroll;
        if(idleTimerRef.current){clearTimeout(idleTimerRef.current);idleTimerRef.current=0;}
      }
      applyTrackTransform(computeTargetY(activeTargetKey),true);
      return;
    }
    if(!userScrollRef.current){
      applyTrackTransform(computeTargetY(activeTargetKey),false);
    }
  },[shownStatus,activeTargetKey,shownLines,fadePhase,applyTrackTransform,computeTargetY]);

  /* Keep the active line at 32% of the viewport height when the panel resizes. */
  useEffect(()=>{
    const vp=viewportRef.current;
    if(shownStatus!=='synced'||!vp||typeof ResizeObserver!=='function')return;
    const ro=new ResizeObserver(()=>{
      if(!userScrollRef.current&&activeTargetKeyRef.current){
        applyTrackTransform(computeTargetY(activeTargetKeyRef.current),true);
      }
    });
    ro.observe(vp);
    return ()=>ro.disconnect();
  },[shownStatus,applyTrackTransform,computeTargetY]);

  /* Wheel and drag update the DOM directly to avoid a React render for each pointer event. */
  useEffect(()=>{
    const vp=viewportRef.current;
    if(shownStatus!=='synced'||!vp)return;

    const onWheel=event=>{
      const track=trackRef.current;
      if(!track||!slots.length)return;
      event.preventDefault();
      enterUserScroll();
      let delta=event.deltaY;
      if(event.deltaMode===1)delta*=28;
      else if(event.deltaMode===2)delta*=vp.clientHeight*0.85;
      const bounds=getScrollBounds();
      const nextY=Math.round(clamp(translateYRef.current-delta,bounds.minY,bounds.maxY)*100)/100;
      translateYRef.current=nextY;
      track.style.transform=`translate3d(0, ${nextY}px, 0)`;
    };

    const onPointerDown=event=>{
      if(event.button!==0&&event.pointerType==='mouse')return;
      pointerRef.current={down:true,id:event.pointerId,startY:event.clientY,lastY:event.clientY,moved:false};
      suppressClickRef.current=false;
    };

    const onPointerMove=event=>{
      const ptr=pointerRef.current;
      if(!ptr.down||event.pointerId!==ptr.id)return;
      if(!ptr.moved&&Math.abs(event.clientY-ptr.startY)>=DRAG_THRESHOLD_PX){
        ptr.moved=true;
        suppressClickRef.current=true;
        enterUserScroll();
        if(vp.setPointerCapture){
          try{vp.setPointerCapture(ptr.id);}catch{}
        }
      }
      if(!ptr.moved||!trackRef.current)return;
      const step=event.clientY-ptr.lastY;
      ptr.lastY=event.clientY;
      const bounds=getScrollBounds();
      const nextY=Math.round(clamp(translateYRef.current+step,bounds.minY,bounds.maxY)*100)/100;
      translateYRef.current=nextY;
      trackRef.current.style.transform=`translate3d(0, ${nextY}px, 0)`;
      resetUserScrollTimer();
    };

    const onPointerEnd=event=>{
      const ptr=pointerRef.current;
      if(!ptr.down||(ptr.id!==null&&event.pointerId!==ptr.id))return;
      const wasMoved=ptr.moved;
      if(ptr.id!==null&&vp.releasePointerCapture){
        try{if(vp.hasPointerCapture?.(ptr.id))vp.releasePointerCapture(ptr.id);}catch{}
      }
      pointerRef.current={down:false,id:null,startY:0,lastY:0,moved:false};
      if(wasMoved){
        resetUserScrollTimer();
        setTimeout(()=>{suppressClickRef.current=false;},0);
      }
    };

    vp.addEventListener('wheel',onWheel,{passive:false});
    vp.addEventListener('pointerdown',onPointerDown);
    vp.addEventListener('pointermove',onPointerMove);
    vp.addEventListener('pointerup',onPointerEnd);
    vp.addEventListener('pointercancel',onPointerEnd);
    return ()=>{
      vp.removeEventListener('wheel',onWheel);
      vp.removeEventListener('pointerdown',onPointerDown);
      vp.removeEventListener('pointermove',onPointerMove);
      vp.removeEventListener('pointerup',onPointerEnd);
      vp.removeEventListener('pointercancel',onPointerEnd);
    };
  },[shownStatus,slots,enterUserScroll,getScrollBounds,resetUserScrollTimer]);

  /* Fill the gap indicator in 60 steps from the playback clock. Pausing stops the timer. */
  useEffect(()=>{
    if(shownStatus!=='synced'||!shownGap||!clock)return;
    const gapKey=`gap:${shownGap.after}`;
    const from=shownGap.from;
    const span=Math.max(0.001,shownGap.to-from);
    const STEPS=60;
    let timer=0;
    let lastQuant=-1;
    let waits=0;

    const tick=()=>{
      timer=0;
      const dots=dotElsRef.current.get(gapKey);
      const pos=clock.position();
      const p=clamp((pos-from)/span,0,1);
      // The dot row can mount a moment after the gap starts.
      if(!(dots&&dots.length===3)&&waits++<20){timer=setTimeout(tick,50);return;}
      if(dots&&dots.length===3){
        const quant=Math.round(p*STEPS);
        if(quant!==lastQuant){
          lastQuant=quant;
          for(let k=0;k<3;k++){
            const seg=clamp((quant/STEPS-k/3)*3,0,1);
            const op=0.24+seg*0.76;
            dots[k]?.style.setProperty('--ll-dot-op',op.toFixed(3));
          }
        }
      }
      if(playing&&p<1)timer=setTimeout(tick,Math.max(16,span*1000/STEPS));
    };
    tick();
    return ()=>{if(timer)clearTimeout(timer);};
  },[shownStatus,shownGap?.after,shownGap?.from,shownGap?.to,clock,playing]);

  const seekable=typeof onSeek==='function'&&shownStatus==='synced';

  const handleLineClick=useCallback(timeSec=>{
    if(suppressClickRef.current||typeof onSeek!=='function')return;
    onSeek(timeSec);
    if(userScrollRef.current)exitUserScroll(false);
  },[onSeek,exitUserScroll]);

  const plainLines=useMemo(()=>{
    if(shownStatus!=='plain')return EMPTY_LINES;
    return String(shown.plain||'').split(/\r?\n/);
  },[shownStatus,shown.plain]);

  const stageFadeAttr=fadePhase==='idle'?undefined:fadePhase;

  return (
    <div className="ll" data-status={shownStatus} data-reduced={reduced?'true':undefined} ref={rootRef}>
      <div className="ll-stage" data-fade={stageFadeAttr}>
        {shownStatus==='loading'&&(
          <div className="ll-skeleton" role="status" aria-busy="true" aria-label={tr('Loading lyrics')}>
            <div className="ll-skel-bar"/>
            <div className="ll-skel-bar"/>
            <div className="ll-skel-bar"/>
            <div className="ll-skel-bar"/>
          </div>
        )}

        {shownStatus==='instrumental'&&(
          <div className="ll-centered">
            <p className="ll-status-t2">{tr('♪ Instrumental')}</p>
          </div>
        )}

        {shownStatus==='notfound'&&(
          <div className="ll-centered">
            <p className="ll-status-t3">{tr('No lyrics found')}</p>
          </div>
        )}

        {shownStatus==='limited'&&(
          <div className="ll-centered">
            <p className="ll-status-t3">{tr('Temporarily unavailable. Try in {seconds} seconds',{seconds:shown.seconds})}</p>
          </div>
        )}

        {shownStatus==='error'&&(
          <div className="ll-centered">
            <p className="ll-status-t3">{tr("Couldn't load lyrics")}</p>
            <button type="button" className="ll-retry" onClick={()=>onRetry?.()}>
              {tr('Retry')}
            </button>
          </div>
        )}

        {shownStatus==='plain'&&(
          <div className="ll-plain-wrap">
            <div className="ll-plain-note">{tr("Lyrics aren't synced")}</div>
            <div className="ll-plain-scroll">
              <div className="ll-plain-body">
                {plainLines.map((raw,idx)=>{
                  const text=raw.trim();
                  return text
                    ?<p key={idx} className="ll-plain-line">{text}</p>
                    :<div key={idx} className="ll-plain-break" aria-hidden="true"/>;
                })}
              </div>
            </div>
          </div>
        )}

        {shownStatus==='synced'&&(shownLines.length>0?(
          <div className="ll-viewport" ref={viewportRef}>
            <div className="ll-track ll-no-transition" ref={trackRef}>
              {slots.map(slot=>{
                if(slot.kind==='gap'){
                  const isActive=!!shownGap&&shownGap.after===slot.after;
                  return (
                    <div
                      key={slot.key}
                      className="ll-gap"
                      data-active={isActive?'true':undefined}
                      aria-hidden={!isActive||undefined}
                      ref={el=>{
                        if(el)slotElsRef.current.set(slot.key,el);
                        else slotElsRef.current.delete(slot.key);
                      }}
                    >
                      {[0,1,2].map(dotIdx=>(
                        <span
                          key={dotIdx}
                          className="ll-dot"
                          ref={el=>{
                            const arr=dotElsRef.current.get(slot.key)||[];
                            if(el){
                              arr[dotIdx]=el;
                              dotElsRef.current.set(slot.key,arr);
                            }else if(arr.length){
                              arr[dotIdx]=null;
                            }
                          }}
                        />
                      ))}
                    </div>
                  );
                }

                const d=computeLineDistance(slot.index,shownActiveIndex,shownGap);
                const isPast=d<0;
                const jumpTitle=seekable?tr('Jump to {time}',{time:formatTime(slot.line.t)}):undefined;
                return (
                  <button
                    key={slot.key}
                    type="button"
                    className="ll-line"
                    data-line-index={slot.index}
                    data-dist={distToAttr(d)}
                    data-past={isPast?'true':undefined}
                    data-seekable={seekable?'true':'false'}
                    aria-current={d===0?'true':undefined}
                    title={jumpTitle}
                    tabIndex={seekable?0:-1}
                    onClick={()=>handleLineClick(slot.line.t)}
                    ref={el=>{
                      if(el)slotElsRef.current.set(slot.key,el);
                      else slotElsRef.current.delete(slot.key);
                    }}
                  >
                    <span className="ll-line-text">{slot.line.text}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ):(
          <div className="ll-centered">
            <p className="ll-status-t3">{tr('No lyrics found')}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
