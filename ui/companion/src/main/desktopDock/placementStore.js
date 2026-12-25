'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {dockBounds}=require('../desktopDockLayout');
const {SEAT}=require('./placement');

// Save the released anchor in logical pixels, the monitor's work area, and nondefault panel sides.
const FILE='moonie-placement.json',LIMIT=2048,SPAN=1e6;
const finite=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=SPAN;
function validRect(rect,sized=true){
  if(!rect||typeof rect!=='object'||Array.isArray(rect))return false;
  const keys=Object.keys(rect);
  return keys.length===4&&['x','y','width','height'].every(key=>keys.includes(key)&&finite(rect[key]))&&
    (!sized||rect.width>0&&rect.height>0);
}
const validId=id=>typeof id==='number'&&Number.isFinite(id)||typeof id==='string'&&id.length>0&&id.length<=64;
function validRecord(record){
  if(!record||typeof record!=='object'||Array.isArray(record))return false;
  const keys=Object.keys(record),display=record.display;
  if(!['display','area','x','y'].every(key=>keys.includes(key))||
    !keys.every(key=>['display','area','x','y','side','drop'].includes(key)))return false;
  if(Object.hasOwn(record,'side')&&record.side!=='right')return false;
  if(Object.hasOwn(record,'drop')&&record.drop!==true)return false;
  if(!display||typeof display!=='object'||Array.isArray(display))return false;
  const fields=Object.keys(display);
  if(!fields.every(key=>['id','label','bounds'].includes(key))||!validId(display.id)||!validRect(display.bounds))return false;
  if(Object.hasOwn(display,'label')&&(typeof display.label!=='string'||display.label.length>128))return false;
  return validRect(record.area)&&finite(record.x)&&finite(record.y);
}
const rect=({x,y,width,height})=>({x,y,width,height});
const same=(a,b)=>a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;

function capturePlacement(display,anchor,sides=null){
  const record={display:{id:display.id,bounds:rect(display.bounds)},area:rect(display.workArea),
    x:Math.round(anchor.x),y:Math.round(anchor.y)};
  if(sides?.side==='right')record.side='right';
  if(sides?.drop===true)record.drop=true;
  if(typeof display.label==='string'&&display.label&&display.label.length<=128)record.display.label=display.label;
  return validRecord(record)?record:null;
}

// Match the monitor by ID, then by unique bounds and name, then by unique name. An ambiguous or missing match
// returns null; keep the record in case the monitor returns.
function findDisplay(saved,displays){
  const list=(Array.isArray(displays)?displays:[]).filter(d=>d&&validId(d.id)&&validRect(d.bounds)&&validRect(d.workArea));
  const byId=list.find(d=>String(d.id)===String(saved.display.id));
  if(byId)return byId;
  const label=saved.display.label;
  const matching=list.filter(d=>same(d.bounds,saved.display.bounds)&&(!label||d.label===label));
  if(matching.length===1)return matching[0];
  if(label){
    const named=list.filter(d=>d.label===label);
    if(named.length===1)return named[0];
  }
  return null;
}

// A moved monitor keeps the anchor's offset. If its work area changes size, preserve each axis's distance to
// the nearer edge before clamping.
function mapAxis(value,from,fromSize,to,toSize,lead=0,leadTo=lead){
  if(fromSize===toSize)return to+(value-from);
  const near=value-lead-from,far=from+fromSize-value;
  return far<=near?to+toSize-far:to+near+leadTo;
}
// Measure from the frame's left edge, which is the rail's left end or the seat when the player opens to its
// right.
function resolvePlacement(saved,displays){
  if(!validRecord(saved))return null;
  const display=findDisplay(saved,displays);
  if(!display)return null;
  const from=saved.area,to=display.workArea,side=saved.side==='right'?'right':'left';
  const lead=area=>side==='right'?SEAT+12:dockBounds(area).width;
  const x=mapAxis(saved.x,from.x,from.width,to.x,to.width,lead(from),lead(to));
  const y=mapAxis(saved.y,from.y,from.height,to.y,to.height);
  return {display,anchor:{x,y},side,drop:saved.drop===true};
}

function createPlacementStore(directory){
  const file=path.join(directory,FILE);
  let value=null,queue=Promise.resolve();
  try{
    const info=fs.lstatSync(file);
    if(info.isFile()&&!info.isSymbolicLink()&&info.size<=LIMIT){
      const record=JSON.parse(fs.readFileSync(file,'utf8'));
      if(record?.schema===1&&Object.keys(record).length===2&&validRecord(record.placement))value=record.placement;
    }
  }catch{}
  function save(next){
    if(!validRecord(next))return Promise.reject(new Error('Invalid dock placement'));
    const record=JSON.parse(JSON.stringify(next));
    value=record;
    const operation=queue.then(async()=>{
      const temporary=file+'.'+randomUUID()+'.tmp';
      await fs.promises.mkdir(directory,{recursive:true});
      try{
        await fs.promises.writeFile(temporary,JSON.stringify({schema:1,placement:record})+'\n',{flag:'wx',mode:0o600,flush:true});
        await fs.promises.rename(temporary,file);
        return record;
      }finally{await fs.promises.rm(temporary,{force:true});}
    });
    queue=operation.catch(()=>{});
    return operation;
  }
  return {get:()=>value,save,settled:()=>queue};
}
module.exports={createPlacementStore,capturePlacement,resolvePlacement,validRecord,FILE};
