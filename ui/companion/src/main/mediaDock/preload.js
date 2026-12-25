'use strict';
// Keep the source menu available for a single source so the user can pin it.
function initializeMediaDock(document,ipcRenderer){
 const byId=id=>document.getElementById(id),dock=byId('dock'),mark=byId('mark'),seek=byId('seek'),volume=byId('volume'),art=byId('artwork');
 let current=null,hover=false,dragging=false,volumeDragging=false;
 const title=byId('title'),titleText=title.ownerDocument.createElement('span'),motionQuery=window.matchMedia('(prefers-reduced-motion: reduce)');
 titleText.className='title-scroll';title.replaceChildren(titleText);
 let titleAnimation=null,titleKey='',titleFrame=0,titleMotion;
 function updateTitleMotion(){
  titleFrame=0;
  const distance=Math.max(0,titleText.scrollWidth-title.clientWidth),reduced=titleMotion==='reduced'||(!titleMotion&&motionQuery.matches);
  const animate=dock.classList.contains('expanded')&&!reduced&&distance>2;
  const key=JSON.stringify([titleText.textContent,distance,animate]);if(key===titleKey)return;titleKey=key;
  titleAnimation?.cancel();titleAnimation=null;title.classList.toggle('scrolling',animate);
  if(!animate)return;
  const travel=Math.max(2000,distance/24*1000),duration=travel*2+4000;
  titleAnimation=titleText.animate([
   {transform:'translateX(0)',offset:0},{transform:'translateX(0)',offset:2000/duration},
   {transform:`translateX(-${distance}px)`,offset:(2000+travel)/duration},
   {transform:`translateX(-${distance}px)`,offset:(4000+travel)/duration},{transform:'translateX(0)',offset:1},
  ],{duration,iterations:Infinity,easing:'linear'});
 }
 function scheduleTitle(){if(titleFrame)cancelAnimationFrame(titleFrame);titleFrame=requestAnimationFrame(updateTitleMotion);}
 const titleResize=new ResizeObserver(scheduleTitle);titleResize.observe(title);motionQuery.addEventListener('change',scheduleTitle);
 void title.ownerDocument.fonts.ready.then(scheduleTitle);
 window.addEventListener('unload',()=>{titleResize.disconnect();motionQuery.removeEventListener('change',scheduleTitle);cancelAnimationFrame(titleFrame);titleAnimation?.cancel();},{once:true});
 const send=(action,value)=>ipcRenderer.send('media-dock-action',{action,value,id:current?.id,generation:current?.generation});
 const format=value=>{const n=Math.max(0,Math.floor(Number(value)||0)),h=Math.floor(n/3600),m=Math.floor(n/60)%60,s=n%60;return(h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s).padStart(2,'0');};
 const hit=value=>{if(value!==hover){hover=value;send('hover',value);}};
 document.addEventListener('mousemove',event=>{const target=dock.classList.contains('expanded')?byId('panel'):mark,r=target.getBoundingClientRect();hit(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom);});
 document.addEventListener('mouseleave',()=>hit(false));
 mark.onclick=()=>send('expand');byId('source').onclick=()=>send('sources');
 for(const button of document.querySelectorAll('[data-action]'))button.onclick=()=>send(button.dataset.action);
 seek.onpointerdown=()=>{dragging=true;};seek.oninput=()=>{byId('elapsed').textContent=format(seek.value);seek.style.setProperty('--progress',100*Number(seek.value)/Math.max(1,Number(seek.max))+'%');};seek.onchange=()=>{send('seek',Number(seek.value));dragging=false;};seek.onpointercancel=()=>{dragging=false;};
 volume.onpointerdown=()=>{volumeDragging=true;};volume.oninput=()=>send('volume',Number(volume.value));volume.onchange=()=>{volumeDragging=false;};volume.onpointercancel=()=>{volumeDragging=false;};
 document.addEventListener('pointerup',()=>{dragging=false;volumeDragging=false;});
 art.onerror=()=>{art.hidden=true;};
 ipcRenderer.on('media-dock-state',(_event,data)=>{
  const labels=data.labels||{};document.documentElement.lang=data.language||'en-US';
  const switched=current?.id!==data.current?.id||current?.generation!==data.current?.generation;if(switched){dragging=false;volumeDragging=false;}current=data.current;
  dock.classList.toggle('expanded',!!data.expanded);dock.classList.toggle('empty',!current);mark.setAttribute('aria-label',data.expanded?labels.collapse:labels.expand);
  const nextTitle=current?.title||labels.empty||'';if(titleText.textContent!==nextTitle)titleText.textContent=nextTitle;title.title=nextTitle;titleMotion=data.motion;scheduleTitle();
  byId('source').textContent=current?[current.source,current.artist].filter(Boolean).join(' · '):labels.start;byId('source').disabled=!current||!data.sources?.length;
  byId('play').firstElementChild.textContent=String.fromCharCode(current?.playing?0xe034:0xe037);byId('play').title=current?.playing?labels.pause:labels.play;byId('play').setAttribute('aria-label',byId('play').title);
  byId('mute').firstElementChild.textContent=String.fromCharCode(current?.muted?0xe04f:0xe050);byId('mute').title=current?.muted?labels.unmute:labels.mute;byId('mute').setAttribute('aria-label',byId('mute').title);
  mark.title=labels.shortcut;byId('source').title=labels.choose;volume.setAttribute('aria-label',labels.volume||'Volume');seek.setAttribute('aria-label',labels.position||'Playback position');
  for(const key of ['previous','next','backward','forward']){const button=document.querySelector('[data-action='+key+']');button.title=labels[key]||key;button.setAttribute('aria-label',button.title);}
  const capabilities=new Set(current?.capabilities||[]);
  for(const button of document.querySelectorAll('[data-action]'))button.disabled=!capabilities.has(button.dataset.action==='toggle'?(current?.playing?'pause':'play'):button.dataset.action);
  seek.disabled=!capabilities.has('seek')||!(current?.duration>0);volume.disabled=!capabilities.has('volume');
  if(!dragging){seek.max=current?.duration||1;seek.value=current?.position||0;seek.style.setProperty('--progress',100*Number(seek.value)/Number(seek.max)+'%');byId('elapsed').textContent=format(current?.position);}
  byId('duration').textContent=format(current?.duration);if(!volumeDragging)volume.value=current?.muted?0:current?.volume??1;
  const artwork=current?.artwork||'';if(art.dataset.url!==artwork){art.dataset.url=artwork;art.hidden=!artwork;if(artwork)art.src=artwork;else art.removeAttribute('src');}
  for(const name of ['--surface','--surface2','--border','--text','--text2','--assistant-icon-color']){const value=data.theme?.[name];if(typeof value==='string'&&value.length<100){if(value)document.documentElement.style.setProperty(name,value);else document.documentElement.style.removeProperty(name);}}
  for(const element of document.querySelectorAll('.contents button,.contents input'))element.tabIndex=data.expanded?0:-1;
 });
}
if(typeof window!=='undefined'){const {ipcRenderer}=require('electron');window.addEventListener('DOMContentLoaded',()=>initializeMediaDock(document,ipcRenderer));}else module.exports=initializeMediaDock;
