'use strict';
// Limit input size and sort timestamps before handing remote text to the renderer.
const MAX_INPUT=262144,MAX_LINES=2000,MAX_TEXT=500,MAX_PLAIN=100000;
const STAMP=/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*/y;
const WORD=/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;
const CONTROL=/[\u0000-\u0008\u000b-\u001f\u007f]/g;
const clean=value=>value.replace(WORD,' ').replace(CONTROL,'').replace(/\s+/g,' ').trim().slice(0,MAX_TEXT);

function parseLrc(input){
 const text=typeof input==='string'?input.slice(0,MAX_INPUT):'';
 let offset=0,order=0;const stamped=[];
 for(const raw of text.split(/\r\n|\r|\n/)){
  const line=raw.trim();if(!line)continue;
  const tag=/^\[([a-z#][a-z0-9#_-]*):([^\]]*)\]\s*$/i.exec(line);
  if(tag){
   if(tag[1].toLowerCase()==='offset'&&/^\s*[+-]?\d{1,6}\s*$/.test(tag[2]))offset=Number(tag[2]);
   continue;
  }
  const times=[];STAMP.lastIndex=0;let match,end=0;
  while((match=STAMP.exec(line))){
   const seconds=Number(match[2]);if(seconds>=60)break;
   times.push(Number(match[1])*60+seconds+(match[3]?Number('0.'+match[3]):0));end=STAMP.lastIndex;
  }
  if(!times.length)continue;
  const body=clean(line.slice(end));
  for(const t of times)stamped.push({t,text:body,order:order++});
 }
 // A positive LRC offset shows lyrics sooner.
 const shift=offset/1000;
 stamped.sort((a,b)=>a.t-b.t||a.order-b.order);
 const lines=[];
 for(const row of stamped){
  const t=Math.round(Math.max(0,row.t-shift)*1000)/1000;
  if(row.text){if(lines.length>=MAX_LINES)break;lines.push({t,text:row.text});continue;}
  // A blank timestamp marks the end of the previous line, including instrumental gaps.
  const last=lines.at(-1);if(last&&last.end===undefined&&t>last.t)last.end=t;
 }
 return lines;
}
function cleanPlain(input){
 if(typeof input!=='string')return '';
 return input.slice(0,MAX_PLAIN).replace(/\r\n?/g,'\n').replace(CONTROL,'').split('\n').map(line=>line.replace(WORD,' ').replace(/[ \t]+/g,' ').trim()).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
module.exports={parseLrc,cleanPlain,MAX_LINES,MAX_TEXT};
