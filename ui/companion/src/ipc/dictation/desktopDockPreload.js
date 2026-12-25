'use strict';
function initializeDictationDock(document,ipcRenderer){
 const dock=document.querySelector('#dock'),label=document.querySelector('#label'),shortcut=document.querySelector('#shortcut'),action=document.querySelector('#action'),cancel=document.querySelector('#cancel'),mark=document.querySelector('#mark'),copy=document.querySelector('#copy'),next=document.querySelector('#next');
 let level=0,previous=0,interactive=false;
 function hit(value){if(value===interactive)return;interactive=value;ipcRenderer.send('dictation-dock-action',value?'enter':'leave');}
 document.documentElement.addEventListener('mousemove',event=>{
  const target=dock.classList.contains('expanded')?document.querySelector('#panel'):mark,r=target.getBoundingClientRect();
  hit(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom);
 });
 document.documentElement.addEventListener('mouseleave',()=>hit(false));
 action.addEventListener('click',()=>ipcRenderer.send('dictation-dock-action','toggle'));
 mark.addEventListener('click',()=>ipcRenderer.send('dictation-dock-action','toggle'));
 cancel.addEventListener('click',()=>ipcRenderer.send('dictation-dock-action','cancel'));
 copy.addEventListener('click',()=>ipcRenderer.send('dictation-dock-action','copy'));
 next.addEventListener('click',()=>ipcRenderer.send('dictation-dock-action','next'));
 ipcRenderer.on('dictation-dock-state',(_event,data)=>{
  dock.dataset.state=data.state;dock.dataset.active=String(['arming','recording','processing'].includes(data.state));dock.dataset.visible=data.visible===false?'false':'true';dock.classList.toggle('expanded',data.expanded);label.textContent=data.label;mark.setAttribute('aria-label',data.label);mark.tabIndex=0;action.tabIndex=data.expanded?0:-1;
  document.documentElement.dataset.motion=data.motion==='reduced'?'reduced':'smooth';
  if(data.state!=='recording'){level=0;previous=0;for(let i=1;i<=4;i++)dock.style.removeProperty('--bar-'+i);}
  action.setAttribute('aria-label',data.actionLabel||data.label);action.title=data.actionLabel||data.label;action.disabled=['processing','arming'].includes(data.state)||data.state==='recovery';mark.disabled=['processing','arming'].includes(data.state);cancel.title=data.cancel;cancel.setAttribute('aria-label',data.cancel);copy.title=data.copy;copy.setAttribute('aria-label',data.copy);copy.tabIndex=data.state==='recovery'&&data.expanded?0:-1;
  shortcut.textContent=data.preview||data.shortcut;shortcut.title=data.preview||'';document.documentElement.lang=data.language||'en';
  next.hidden=true;next.tabIndex=-1;
  for(const name of ['--surface','--surface2','--border','--text','--text-secondary','--assistant-icon-color']){const value=data.theme?.[name];if(typeof value==='string'&&value.length<100)document.documentElement.style.setProperty(name,value);}
 });
 ipcRenderer.on('dictation-dock-level',(_event,rms)=>{
  if(dock.dataset.state!=='recording'||!Number.isFinite(rms))return;
  const next=Math.max(0,Math.min(1,(Math.sqrt(Math.max(0,rms))-.03)*2.5));
  previous=level;level=next>level?next:level*.55+next*.45;
  [level*.7,level,previous*.8+level*.12,level*.48].forEach((n,i)=>dock.style.setProperty('--bar-'+(i+1),String(.9+n*.22)));
 });
}
if(typeof window!=='undefined'){const {ipcRenderer}=require('electron');window.addEventListener('DOMContentLoaded',()=>initializeDictationDock(document,ipcRenderer));}else module.exports=initializeDictationDock;
