// Sample the critically damped spring into compositor keyframes. When the target changes mid-scroll, preserve
// position and velocity.

// At this angular frequency, a 60–140px line change comes within 1px in about 0.5s and settles in 0.56–0.63s.
export const SCROLL_OMEGA=13;
const REST_PX=.5,REST_VELOCITY=4,MAX_SECONDS=1,STEP_SECONDS=1/120;

// Offset is the signed distance still to travel (position - target), in px; velocity in px/s.
export function springState(offset,velocity,t,omega=SCROLL_OMEGA){
  const decay=Math.exp(-omega*t),b=velocity+omega*offset,x=(offset+b*t)*decay;
  return {offset:x,velocity:(b-omega*(offset+b*t))*decay};
}

export function springSettleSeconds(offset,velocity,omega=SCROLL_OMEGA){
  for(let t=STEP_SECONDS;t<MAX_SECONDS;t+=STEP_SECONDS){
    const s=springState(offset,velocity,t,omega);
    if(Math.abs(s.offset)<REST_PX&&Math.abs(s.velocity)<REST_VELOCITY)return t;
  }
  return MAX_SECONDS;
}

// Sample every STEP_SECONDS and end exactly at the target.
export function springScroll(from,to,velocity=0,omega=SCROLL_OMEGA){
  const offset=from-to;
  if(Math.abs(offset)<REST_PX&&Math.abs(velocity)<REST_VELOCITY)return null;
  const seconds=springSettleSeconds(offset,velocity,omega),steps=Math.max(1,Math.round(seconds/STEP_SECONDS)),positions=[];
  for(let i=0;i<steps;i++)positions.push(to+springState(offset,velocity,i*seconds/steps,omega).offset);
  positions.push(to);
  return {durationMs:seconds*1000,positions};
}
