// Pointer movement drives the wings, not model translation: the native window already follows the drag. Dampen
// the swing after release.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function createFlight(animator){
  let grip=null;
  const active=()=>!!grip;
  function move(input,t) {
    if(!input) {
      grip=null;animator.drag(null,null,t);return 0;
    }
    if(input.release) {
      if(!grip)return 0;
      const speed=Math.hypot(grip.dx,grip.dy);
      grip.duration=.22+Math.min(.36,speed/5200);
      grip.from=t;
      return Math.ceil(grip.duration*1000)+42;
    }
    if(grip?.from!=null)return 0;
    const x=Number.isFinite(input.x)?input.x:0,y=Number.isFinite(input.y)?input.y:0;
    const dt=Math.max(.008,t-(grip?.t??t-.018));
    const vx=(x-(grip?.x||0))/dt,vy=(y-(grip?.y||0))/dt;
    const weight=1-Math.exp(-dt*19);
    const ease=(a,v)=>(a||0)*(1-weight)+weight*clamp(v,-1900,1900);
    const dx=ease(grip?.dx,vx),dy=ease(grip?.dy,vy);
    // Ignore sub-pixel pointer jitter.
    const previous=grip?.travel||{axis:0,turns:0,peak:0,distance:0};
    const axis=Math.abs(x-previous.peak)>27?Math.sign(x-previous.peak):previous.axis;
    if(axis&&previous.axis&&axis!==previous.axis&&dt<.27)previous.turns++;
    if((axis>0&&x>previous.peak)||(axis<=0&&x<previous.peak))previous.peak=x;
    previous.axis=axis;previous.distance+=Math.hypot(x-(grip?.x||0),y-(grip?.y||0));
    grip={x,y,t,dx,dy,travel:previous};
    animator.drag(dx/1080,dy/1080,t);
  }
  function sample(t) {
    if(!grip)return false;
    const {from,duration,dx,dy}=grip;
    if(from==null)return true;
    const u=clamp((t-from)/duration,0,1);
    if(u===1){
      const {turns,distance}=grip.travel;
      move(null,t);animator.landed?.(t,turns>=3,distance);return false;
    }
    const phase=1-u*u*(3-2*u);
    const fall=Math.exp(-8*Math.max(0,from-grip.t-.012));
    const wave=Math.sin(u*Math.PI);
    animator.drag(dx*fall*phase/1060,dy*fall*phase/1060+.3*Math.sin((t-from)*28)*wave,t);
    return true;
  }
  return {move,active,sample};
}
