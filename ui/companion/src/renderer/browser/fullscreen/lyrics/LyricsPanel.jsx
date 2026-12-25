import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import './lyricsPanel.css';

const SPRING='cubic-bezier(0.22, 1, 0.36, 1)';
const MORPH_MS=520;
const ART_FADE_MS=280;
const SEEK_HIDE=[{opacity:1},{opacity:0,offset:.25},{opacity:0,offset:.99},{opacity:1}];

// Blur the cover once on a half-resolution canvas instead of filtering every animation frame.
const AMBIENT={a:{x:.3,y:.24,filter:[56,190,.92]},b:{x:.74,y:.68,filter:[64,185,.88]},fade:{x:.5,y:.5,filter:[56,190,.92]}};
function AmbientArt({url,variant}){
  const canvas=useRef(null);
  useEffect(()=>{
    const node=canvas.current;if(!node||!url)return;
    const {x,y,filter:[blur,saturate,brightness]}=AMBIENT[variant];
    const image=new Image();let loaded=false,frame=0,drawn='';
    const draw=()=>{
      frame=0;if(!loaded||!image.naturalWidth)return;
      const width=node.clientWidth,height=node.clientHeight;if(!width||!height)return;
      const w=Math.max(1,Math.round(width/2)),h=Math.max(1,Math.round(height/2)),size=w+'x'+h;
      if(size===drawn)return;drawn=size;node.width=w;node.height=h;
      // Use a CPU canvas when the host requests it. Only the finished image needs compositing.
      const context=node.getContext('2d',node.closest('[data-bake-on-cpu]')?{willReadFrequently:true}:undefined);
      if(!context)return;
      const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight),dw=image.naturalWidth*scale,dh=image.naturalHeight*scale;
      context.clearRect(0,0,w,h);
      context.filter=`blur(${blur/2}px) saturate(${saturate}%) brightness(${brightness})`;
      context.drawImage(image,(w-dw)*x,(h-dh)*y,dw,dh);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(draw);};
    image.onload=()=>{loaded=true;schedule();};
    image.decoding='async';image.src=url;
    const observer=new ResizeObserver(schedule);observer.observe(node);
    return ()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame);image.onload=null;};
  },[url,variant]);
  return <canvas ref={canvas} className={'lp-ambient-img lp-ambient-'+variant} data-baked=""/>;
}

function prefersReduced(propReduced){
  return !!propReduced||typeof window!=='undefined'&&!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function cssBgImage(url){
  if(!url)return undefined;
  return {backgroundImage:`url("${String(url).replace(/\\/g,'\\\\').replace(/"/g,'\\"')}")`};
}

function measureRelative(root,host,isFloating){
  const box=isFloating?root:host;
  if(!box||!host)return null;
  const panel=box.getBoundingClientRect();
  const hostRect=host.getBoundingClientRect();
  const rel=el=>{
    if(!el)return null;
    const r=el.getBoundingClientRect();
    return {
      left:r.left-hostRect.left,
      top:r.top-hostRect.top,
      bottom:r.bottom-hostRect.bottom,
      width:r.width,
      height:r.height,
      panelTop:r.top-panel.top,
      panelBottom:r.bottom-panel.bottom,
    };
  };
  return {
    panelHeight:panel.height,
    panelTop:panel.top-hostRect.top,
    hostHeight:hostRect.height,
    art:rel(root.querySelector(':scope > .art')),
    meta:rel(root.querySelector(':scope > .np-meta')),
    glyph:rel(root.querySelector(':scope > .np-lyrics')),
    ctl:rel(root.querySelector(':scope > .np-ctl')),
    seek:rel(root.querySelector(':scope > .np-seek')),
  };
}

// Keep the pin at the tile's top right when collapsed and the floating panel's top right when open.
export function LyricsPanel({open=false,onToggle,artwork='',trackKey='',reduced=false,t,meta,glyph,controls,seek,lyrics,pin}){
  const rootRef=useRef(null);
  const bodyRef=useRef(null);
  const ambientRef=useRef(null);
  const animsRef=useRef([]);
  const prevOpenRef=useRef(open);
  const snapshotRef=useRef(null);
  const collapsedHeightRef=useRef(0);
  const [collapsing,setCollapsing]=useState(false);

  const cleanArt=typeof artwork==='string'?artwork.trim():'';
  const prevTrackRef=useRef({trackKey,art:cleanArt});
  const [fadingArt,setFadingArt]=useState('');
  const fadeTimerRef=useRef(null);

  useEffect(()=>{
    const prev=prevTrackRef.current;
    if(prev.trackKey===trackKey&&prev.art===cleanArt)return;
    const oldArt=prev.art;
    prevTrackRef.current={trackKey,art:cleanArt};
    clearTimeout(fadeTimerRef.current);
    if(!oldArt||oldArt===cleanArt||prefersReduced(reduced)){
      setFadingArt('');
      return;
    }
    setFadingArt(oldArt);
    fadeTimerRef.current=setTimeout(()=>setFadingArt(''),ART_FADE_MS+40);
    return ()=>clearTimeout(fadeTimerRef.current);
  },[trackKey,cleanArt,reduced]);

  const cancelAnims=()=>{
    for(const a of animsRef.current){try{a.cancel();}catch{}}
    animsRef.current=[];
  };

  const trackAnim=a=>{if(a)animsRef.current.push(a);return a;};

  // Keep the host's height fixed while the panel is positioned absolutely.
  const lockHostFootprint=(host,heightPx)=>{
    if(!host)return;
    if(heightPx>0)host.style.minHeight=`${Math.round(heightPx*10)/10}px`;
  };
  const unlockHostFootprint=host=>{
    if(host)host.style.removeProperty('min-height');
  };

  const captureLive=()=>{
    const root=rootRef.current,host=root?.parentElement;
    // Wait until the transition has consumed the previous geometry before measuring the new layout.
    if(!root||!host||animsRef.current.length>0||prevOpenRef.current!==open||collapsing)return;
    const snap=measureRelative(root,host,open);
    if(snap){
      snapshotRef.current=snap;
      if(!open&&snap.hostHeight>0)collapsedHeightRef.current=snap.hostHeight;
    }
  };

  useLayoutEffect(()=>{
    const root=rootRef.current,host=root?.parentElement;
    if(!root||!host)return;
    const sync=()=>captureLive();
    const observer=new ResizeObserver(sync);
    observer.observe(host);
    // Observe the panel separately: it can resize without changing its host.
    observer.observe(root);
    sync();
    return ()=>observer.disconnect();
  },[open,collapsing,glyph,seek]);

  useLayoutEffect(()=>{
    const root=rootRef.current;
    if(!root)return;
    const input=root.querySelector('.np-volume input[type="range"]');
    if(!input)return;
    const syncVal=()=>input.style.setProperty('--lp-vol',`${Number(input.value)||0}%`);
    syncVal();
    input.addEventListener('input',syncVal);
    return ()=>input.removeEventListener('input',syncVal);
  },[controls,open]);

  useEffect(()=>()=>{
    cancelAnims();
    clearTimeout(fadeTimerRef.current);
    const host=rootRef.current?.parentElement;
    unlockHostFootprint(host);
  },[]);

  useLayoutEffect(()=>{
    const root=rootRef.current,host=root?.parentElement;
    const prevOpen=prevOpenRef.current;
    prevOpenRef.current=open;
    if(!root||!host||prevOpen===open)return;

    const noMotion=prefersReduced(reduced);
    const first=snapshotRef.current;
    cancelAnims();

    if(open){
      if(collapsing)setCollapsing(false);
      const collapsedH=first?.hostHeight||collapsedHeightRef.current||host.getBoundingClientRect().height;
      collapsedHeightRef.current=collapsedH;
      lockHostFootprint(host,collapsedH);

      if(noMotion||!first||typeof root.animate!=='function'){
        captureLive();
        return;
      }

      // The host sets the expanded height and distance the panel rises.
      const hostStyle=getComputedStyle(host);
      const rise=parseFloat(hostStyle.getPropertyValue('--lyrics-rise'))||0;
      const expandedH=parseFloat(hostStyle.getPropertyValue('--lyrics-height'))||collapsedH+rise;

      // Flush layout before measuring the expanded panel.
      void root.offsetHeight;
      const last=measureRelative(root,host,true);
      if(!last)return;

      const timing={duration:MORPH_MS,easing:SPRING,fill:'both'};

      // Keep the panel's bottom edge fixed while it grows.
      const cardAnim=trackAnim(root.animate([
        {top:'0px',height:`${collapsedH}px`},
        {top:`${-rise}px`,height:`${expandedH}px`},
      ],timing));

      const artEl=root.querySelector(':scope > .art');
      if(artEl&&first.art&&last.art){
        const dx=first.art.left-last.art.left;
        const dy=first.art.panelTop-last.art.panelTop;
        const sx=first.art.width/Math.max(1,last.art.width);
        const sy=first.art.height/Math.max(1,last.art.height);
        trackAnim(artEl.animate([
          {transformOrigin:'top left',transform:`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`},
          {transformOrigin:'top left',transform:'translate(0px, 0px) scale(1, 1)'},
        ],timing));
      }

      const metaEl=root.querySelector(':scope > .np-meta');
      if(metaEl&&first.meta&&last.meta){
        const dx=first.meta.left-last.meta.left;
        const dy=first.meta.panelTop-last.meta.panelTop;
        trackAnim(metaEl.animate([
          {transform:`translate(${dx}px, ${dy}px)`},
          {transform:'translate(0px, 0px)'},
        ],timing));
      }

      // The lyrics button becomes the 36×4 grab handle.
      const glyphEl=root.querySelector(':scope > .np-lyrics');
      if(glyphEl&&first.glyph&&last.glyph){
        const dy=first.glyph.panelTop-last.glyph.panelTop;
        trackAnim(glyphEl.animate([
          {transform:`translateY(${dy}px)`},
          {transform:'translateY(0px)'},
        ],timing));
        const icoEl=glyphEl.querySelector('.ico');
        if(icoEl){
          trackAnim(icoEl.animate([
            {opacity:1,transform:'scale(1)'},
            {opacity:0,transform:'scale(.55)',offset:0.42},
            {opacity:0,transform:'scale(.55)'},
          ],timing));
        }
      }

      const seekEl=root.querySelector(':scope > .np-seek');
      if(seekEl&&first.seek&&last.seek){
        const dy=first.seek.panelBottom-last.seek.panelBottom;
        trackAnim(seekEl.animate([
          {transform:`translateY(${dy}px)`},
          {transform:'translateY(0px)'},
        ],timing));
        // Hide the seek row where it crosses the transport: out by about 30ms, back over the final 160ms. The
        // keyframe offsets use eased progress.
        trackAnim(seekEl.animate(SEEK_HIDE,timing));
      }

      const ctlEl=root.querySelector(':scope > .np-ctl');
      if(ctlEl&&first.ctl&&last.ctl){
        const dy=first.ctl.panelBottom-last.ctl.panelBottom;
        trackAnim(ctlEl.animate([
          {transform:`translateY(${dy}px)`},
          {transform:'translateY(0px)'},
        ],timing));
      }

      if(ambientRef.current){
        trackAnim(ambientRef.current.animate([{opacity:0},{opacity:1}],timing));
      }
      if(bodyRef.current){
        trackAnim(bodyRef.current.animate([
          {opacity:0,transform:'translateY(12px)'},
          {opacity:0,transform:'translateY(10px)',offset:0.22},
          {opacity:1,transform:'translateY(0px)'},
        ],timing));
      }

      cardAnim.onfinish=()=>{
        cancelAnims();
        captureLive();
      };
    }else{
      if(noMotion||!first||typeof root.animate!=='function'){
        setCollapsing(false);
        unlockHostFootprint(host);
        // Refresh the collapsed geometry here. Reduced motion skips the reverse animation and its completion
        // handler.
        captureLive();
        return;
      }
      // Keep the lyrics mounted through the 520ms closing animation.
      setCollapsing(true);
    }
  },[open,reduced]);

  useLayoutEffect(()=>{
    if(!collapsing)return;
    const root=rootRef.current,host=root?.parentElement;
    const first=snapshotRef.current;
    if(!root||!host||!first||typeof root.animate!=='function'){
      setCollapsing(false);
      unlockHostFootprint(host);
      return;
    }

    const collapsedH=collapsedHeightRef.current||host.getBoundingClientRect().height;
    lockHostFootprint(host,collapsedH);

    const startTop=first.panelTop;
    const startH=first.panelHeight;

    void root.offsetHeight;
    const last=measureRelative(root,host,true);
    if(!last){
      setCollapsing(false);
      unlockHostFootprint(host);
      return;
    }

    const timing={duration:MORPH_MS,easing:SPRING,fill:'both'};

    const cardAnim=trackAnim(root.animate([
      {top:`${startTop}px`,height:`${startH}px`},
      {top:'0px',height:`${collapsedH}px`},
    ],timing));

    const artEl=root.querySelector(':scope > .art');
    if(artEl&&first.art&&last.art){
      const dx=first.art.left-last.art.left;
      const dy=first.art.panelTop-last.art.panelTop;
      const sx=first.art.width/Math.max(1,last.art.width);
      const sy=first.art.height/Math.max(1,last.art.height);
      trackAnim(artEl.animate([
        {transformOrigin:'top left',transform:`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,borderRadius:'8px'},
        {transformOrigin:'top left',transform:'translate(0px, 0px) scale(1, 1)'},
      ],timing));
    }

    const metaEl=root.querySelector(':scope > .np-meta');
    if(metaEl&&first.meta&&last.meta){
      const dx=first.meta.left-last.meta.left;
      const dy=first.meta.panelTop-last.meta.panelTop;
      trackAnim(metaEl.animate([
        {transform:`translate(${dx}px, ${dy}px)`},
        {transform:'translate(0px, 0px)'},
      ],timing));
    }

    const glyphEl=root.querySelector(':scope > .np-lyrics');
    if(glyphEl&&first.glyph&&last.glyph){
      const dy=first.glyph.panelTop-last.glyph.panelTop;
      trackAnim(glyphEl.animate([
        {transform:`translateY(${dy}px)`},
        {transform:'translateY(0px)'},
      ],timing));
    }

    const seekEl=root.querySelector(':scope > .np-seek');
    if(seekEl&&first.seek&&last.seek){
      const dy=first.seek.panelTop-last.seek.panelTop;
      trackAnim(seekEl.animate([
        {transform:`translateY(${dy}px)`},
        {transform:'translateY(0px)'},
      ],timing));
      trackAnim(seekEl.animate(SEEK_HIDE,timing));
    }

    const ctlEl=root.querySelector(':scope > .np-ctl');
    if(ctlEl&&first.ctl&&last.ctl){
      const dy=first.ctl.panelTop-last.ctl.panelTop;
      trackAnim(ctlEl.animate([
        {transform:`translateY(${dy}px)`},
        {transform:'translateY(0px)'},
      ],timing));
    }

    if(bodyRef.current){
      trackAnim(bodyRef.current.animate([
        {opacity:1},
        {opacity:0,offset:0.3},
        {opacity:0},
      ],timing));
    }
    if(ambientRef.current){
      trackAnim(ambientRef.current.animate([
        {opacity:1},
        {opacity:0,offset:0.72},
        {opacity:0},
      ],timing));
    }

    cardAnim.onfinish=()=>{
      cancelAnims();
      setCollapsing(false);
      unlockHostFootprint(host);
    };
  },[collapsing]);

  function handleKeyDown(e){
    if(open&&e.key==='Escape'){
      e.preventDefault();
      e.stopPropagation();
      captureLive();
      onToggle?.(false);
      rootRef.current?.querySelector(':scope > .np-lyrics')?.focus();
    }
  }

  const mounted=open||collapsing;
  const ambientBg=cssBgImage(cleanArt);
  const fadingAmbientBg=cssBgImage(fadingArt);

  return (
    <div
      ref={rootRef}
      className="lp"
      data-open={open||undefined}
      data-collapsing={collapsing||undefined}
      data-has-glyph={glyph?'':undefined}
      data-has-seek={seek?'':undefined}
      data-has-art={cleanArt?'':undefined}
      data-track={trackKey}
      onPointerDownCapture={captureLive}
      onKeyDownCapture={captureLive}
      onKeyDown={handleKeyDown}
    >
      {mounted&&(
        <div className="lp-ambient" ref={ambientRef} aria-hidden="true">
          {ambientBg&&<AmbientArt url={cleanArt} variant="a"/>}
          {ambientBg&&<AmbientArt url={cleanArt} variant="b"/>}
          {fadingAmbientBg&&<AmbientArt url={fadingArt} variant="fade"/>}
          <div className="lp-ambient-scrim"/>
        </div>
      )}
      <div className="art">
        {cleanArt&&<img src={cleanArt} alt=""/>}
        {fadingArt&&<img className="lp-art-prev" src={fadingArt} alt=""/>}
      </div>
      {pin}
      {meta}
      {glyph}
      {controls}
      {seek}
      {mounted&&(
        <div className="lp-body" ref={bodyRef} role="region" aria-label={t('Lyrics')}>
          {lyrics}
        </div>
      )}
    </div>
  );
}
