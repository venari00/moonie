import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../browser/fullscreen/fullscreen.css';
import '../browser/fullscreen/lyrics/lyricsHost.css';
import {ArtDefinitions} from '../browser/fullscreen/ArtDefinitions';
import {EmptyMediaWidget,MediaWidget} from '../browser/fullscreen/MediaWidget';
import {SPOTIFY_HOST,useLyrics} from '../browser/fullscreen/lyrics/useLyrics';
import {songKey} from './moonie/performance.mjs';
import {createReveal} from './reveal.mjs';
import strings from '../../i18n/features/browser/fullscreen.json';
import './presentation.css';

// The lyrics card replaces the compact player. Keep its bottom edge fixed to the mark when it opens or folds.
function Tile({source,t,lyrics,open,reduced,change,active,height,companion}) {
  const host=useRef(null);
  const [ready,setReady]=useState(false);
  const eligible=lyrics.eligible;
  const expanded=!!(eligible&&ready&&open);
  const restoring=useRef(open);
  useLayoutEffect(()=>{
    const tile=host.current;
    if(!tile)return;
    const measure=()=>{
      const foot=tile.offsetHeight;
      tile.style.setProperty('--lyrics-rise',Math.max(0,height-foot)+'px');
      tile.style.setProperty('--lyrics-height',height+'px');
    };
    measure();
    const observer=new ResizeObserver(measure);observer.observe(tile);
    return ()=>observer.disconnect();
  },[height,eligible]);
  useLayoutEffect(()=>setReady(eligible),[eligible]);
  useEffect(()=>{if(expanded||!open)restoring.current=false;},[open,expanded]);

  const toggle=next=>{
    if(!companion)change('lyrics',next);
    else if(!next)change('widget',false);
  };
  function fold(event) {
    // Click unused space to return to the compact player without intercepting its controls.
    if(!active||event.defaultPrevented||event.target.closest('button,input,.np-ctl,.np-volume,.np-seek,.lp-body'))return;
    change('widget',false);
  }
  return <div className="ambient dock-position">
    <div className="amb-in">
      <section ref={host} data-w="media" data-lyrics-host={eligible||undefined} onClick={fold}
        data-lyrics={expanded?'open':undefined} className="wd glass np">
        {source?<MediaWidget {...{source,t,reduced,active}} instantOpen={restoring.current}
          lyrics={eligible?lyrics:null} open={expanded} onToggle={toggle}/>:
          <EmptyMediaWidget t={t}/>}
      </section>
    </div>
  </div>;
}

function Presentation({state,source,api,visible}) {
  const {preferences,layout,reduced,language='en-US'}=state;
  const companion=!!preferences.companion;
  const t=(key,values={})=>(strings[language]?.[key]??key).replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');
  const span=layout.railWidth+layout.gutter;
  const raised=span<=455;
  const width=Math.min(1440,Math.max(1250,layout.workWidth),Math.floor((span-(raised?26:102))/.245));
  const available=Math.max(1,layout.homeHeight-(raised?136:34));
  // Scale the entire card on a short display. Shrinking only the scroller puts the second line inside the
  // bottom fade.
  const fit=Math.min(1,available/336);
  const height=Math.min(Math.round(74+width*7/30),Math.floor(available/fit));
  const result=useLyrics(source,visible);
  // A lookup can finish after the dock closes and reopens. Let the preload control visibility, not a stale
  // result.
  const lyrics=companion&&source?.sourceHost===SPOTIFY_HOST&&!result.eligible
    ?{...result,eligible:true,status:'error'}:result;
  const key=songKey(source);
  useEffect(()=>{
    api.score(key,visible&&lyrics.status==='synced'?lyrics.lines:null);
    return ()=>api.score(key,null);
  },[key,lyrics.lines,lyrics.status,visible,api]);
  const layer=useRef(null),reveal=useRef(null);
  useLayoutEffect(()=>{
    const spring=createReveal(layer.current,api.recheck);
    reveal.current=spring;
    return ()=>spring.dispose();
  },[api]);
  useLayoutEffect(()=>{
    reveal.current.show(visible,reduced);
    api.ready?.(visible&&companion);
  },[visible,reduced,api,companion]);
  function rim(event) {
    if(reduced)return;
    const glass=event.target.closest('.glass');
    if(!glass)return;
    const r=glass.getBoundingClientRect();
    glass.style.setProperty('--mx',Math.round(event.clientX-r.left)+'px');
    glass.style.setProperty('--my',Math.round(event.clientY-r.top)+'px');
  }
  return <div className="fullscreen-newtab" data-bake-on-cpu="">
    <div className="vp ready" data-wall="silk" data-language={language} data-moonie={companion?'':undefined}
      data-reduce={reduced||undefined} data-playing={source?.playing?'on':'off'}
      style={{'--dock-screen':width+'px','--dock-height':height+'px','--dock-fit':fit}} onPointerMove={rim}>
      <ArtDefinitions/>
      <div ref={layer} className="widget-layer dock-motion" inert={!visible}>
        <Tile key={companion?'moonie':'dock'} {...{height,source,t,lyrics,reduced,companion}} active={visible}
          open={companion||preferences.lyrics} change={api.change}/>
      </div>
    </div>
  </div>;
}

export function createPresenter(node,api) {
  const root=createRoot(node);
  let mounted=false,sampled,source,timer=0,last=null;
  function render(state) {
    const {preferences:p,media,show,compact}=state;
    // The dock uses sheet for the open lyrics card. Compact refers to the player, not the expanded card.
    const visible=p.companion?!!(media&&show&&state.sheet):!!(media&&show&&!compact&&p.widget);
    // A dock hover or dictation preview is not a new position sample.
    const stamp=JSON.stringify([state.sample,state.sampledAt,songKey(state.source)]);
    const signature=JSON.stringify([stamp,state.language,state.layout,state.reduced,visible,p.companion,p.lyrics,media,show]);
    if(last===signature)return;
    last=signature;
    if(visible) {
      clearTimeout(timer);timer=0;
      mounted=true;
    }
    if(!mounted)return;
    if(!visible&&(!media||!show||state.reduced)) {clear();return;}
    if(stamp!==sampled) {
      sampled=stamp;
      const current=state.source;
      const elapsed=current?.playing&&state.sampledAt?Math.max(0,(Date.now()-state.sampledAt)/1000):0;
      source=current?{...current,position:Math.min(current.duration||Infinity,current.position+elapsed)}:null;
    }
    root.render(<Presentation {...{state,source,api,visible}}/>);
    if(!visible&&!timer)timer=setTimeout(clear,310);
  }
  function clear() {
    clearTimeout(timer);timer=0;
    root.render(null);mounted=false;sampled=source=null;api.recheck();
  }
  function contains(x,y) {
    if(!mounted||x<0||y<0||x>=window.innerWidth||y>=window.innerHeight)return false;
    const el=document.elementFromPoint(x,y);
    return !!el?.closest('#presenter :is(.lp[data-open],.lp[data-collapsing],.wd)');
  }
  return {render,contains,dispose(){clearTimeout(timer);root.unmount();}};
}
