// The timeline expects lines sorted by start time in seconds. An explicit end is optional.
export const INTRO_GAP=3,LINE_GAP=4;
export function activeIndexAt(lines,position){
  let low=0,high=lines.length-1,found=-1;
  while(low<=high){const mid=(low+high)>>1;if(lines[mid].t<=position){found=mid;low=mid+1;}else high=mid-1;}
  return found;
}
// An intro longer than 3s, or a blank-stamp break of 4s or more before the next line.
export function gapAt(lines,position,index=activeIndexAt(lines,position)){
  if(!lines.length)return null;
  if(index<0)return lines[0].t>INTRO_GAP?{after:-1,from:0,to:lines[0].t}:null;
  const line=lines[index],next=lines[index+1];
  if(next&&Number.isFinite(line.end)&&position>=line.end&&next.t-line.end>=LINE_GAP)return {after:index,from:line.end,to:next.t};
  return null;
}
// The next position (seconds) at which activeIndexAt or gapAt can change, or Infinity.
export function nextChangeAt(lines,position,index=activeIndexAt(lines,position)){
  if(!lines.length)return Infinity;
  const next=lines[index+1]?.t??Infinity,end=index>=0?lines[index].end:undefined;
  return Number.isFinite(end)&&end>position?Math.min(end,next):next;
}
export const sameGap=(a,b)=>a===b||!!a&&!!b&&a.after===b.after&&a.from===b.from&&a.to===b.to;
export const formatTime=value=>{const s=Math.max(0,Math.floor(value));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
