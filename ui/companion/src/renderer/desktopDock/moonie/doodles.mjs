import {clamp,mix,smooth} from './surface.mjs';
import {puppyEyes} from './special.mjs';

// Draw in portrait coordinates outside the camera transform. The finger and stroke share the same evaluated
// point.
export const mistLength={heartGlass:12.45,moonGlass:12.15,smileGlass:12.6,questionGlass:11.7,kissGlass:10.1};
export const onGlass=name=>Object.hasOwn(mistLength,name);
export const glass={x:-195,y:841,w:1330,h:1170};
const paths={
  heartGlass:[
    [.137,1,3,-84,-60,-258,-256,-269,-287,-115],
    [.34,1,-287,-115,-331,48,-150,135,8,262],
    [.54,1,8,262,84,153,313,69,276,-96],
    [.731,1,276,-96,243,-268,76,-234,3,-84],
    [1,0,3,-84,-22,-84,-33,-95,-24,-127]
  ],
  moonGlass:[
    [.21,1,69,-284,-106,-300,-281,-152,-257,38],
    [.45,1,-257,38,-235,236,-24,318,134,219],
    [.58,1,134,219,179,192,222,151,241,80],
    [.8,1,241,80,100,163,-57,67,-46,-98],
    [.966,1,-46,-98,-42,-177,-6,-235,69,-284],
    [1,0,69,-284,70,-291,75,-294,83,-299]
  ],
  smileGlass:[
    [.11,1,-164,-178,-171,-164,-165,-145,-162,-99],
    [.29,0,-162,-99,-154,-235,121,-245,151,-187],
    [.4,1,151,-187,147,-166,156,-131,152,-123],
    [.57,0,152,-123,52,-86,-225,-112,-251,23],
    [.78,1,-251,23,-227,155,-97,201,4,197],
    [1,1,4,197,126,193,201,114,241,7]
  ],
  questionGlass:[
    [.24,1,-181,-119,-175,-264,34,-308,131,-206],
    [.48,1,131,-206,219,-115,129,-29,65,14],
    [.69,1,65,14,20,42,-14,74,-11,130],
    [.89,0,-11,130,-26,142,-33,182,-20,250],
    [1,1,-20,250,-22,257,-23,267,-18,269]
  ]
};
const tables=new Map();
function sample(strokes,f){
  let start=0;
  for(const [end,pen,ax,ay,bx,by,cx,cy,dx,dy] of strokes){
    if(f>end){start=end;continue;}
    const q=(f-start)/(end-start),t=.61*q+.39*smooth(0,1,q),s=1-t;
    const a=s*s*s,b=3*t*s*s,c=3*t*t*s,d=t*t*t;
    return {x:a*ax+b*bx+c*cx+d*dx,y:a*ay+b*by+c*cy+d*dy,pen};
  }
}
export function strokes(kind){
  if(!tables.has(kind))tables.set(kind,Array.from({length:211},(_,i)=>sample(paths[kind],i/210)));
  return tables.get(kind);
}
export const penProgress=t=>clamp((t-.277)/.228);
export function inkTip(kind,t) {
  const line=strokes(kind),at=penProgress(t)*(line.length-1),i=Math.min(line.length-2,at|0);
  return {x:mix(line[i].x,line[i+1].x,at-i),y:mix(line[i].y,line[i+1].y,at-i),pen:line[i+1].pen};
}
const hit=(t,m,r)=>smooth(r,0,Math.abs(t-m));
const span=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);

export function breathOnGlass(p,kind,t){
  const kiss=kind==='kissGlass';
  const inhale=hit(t,.089,.078),exhale=span(t,.10,.145,.202,.245);
  const press=kiss?span(t,.182,.266,.305,.388):0;
  const draw=kiss?0:span(t,.21,.265,.514,.58);
  const close=span(t,.015,.134,.16,.262);
  const look=span(t,.072,.156,kiss?.417:.591,kiss?.47:.65);
  const delight=hit(t,kiss?.438:.632,.092);
  const study=span(t,.66,.718,.812,.909);
  const question=kind==='questionGlass';
  const q=kiss?{x:0,y:0,pen:0}:inkTip(kind,t);
  p.item=span(t,.109,.161,.845,.994);
  p.trace=draw;
  p.size+=.108*close+.152*press;
  p.purse+=press+.75*exhale;
  p.lean-=81*close;
  p.turn-=.204*look-.17*press+.076*draw;
  p.shift-=141*look+744*press;
  p.lift+=57*close+170*press;
  p.nod+=.133*close-.044*draw+.034*q.y/240*draw;
  p.roll+=.088*draw*(q.y/240)-.127*close+.102*press-.155*study;
  p.squash+=.086*hit(t,.029,.029)-.069*inhale+.086*exhale+.047*press;
  p.lookX-=look+.84*study-.35*q.x/280*draw;
  p.lookY+=draw*(q.y/304-.166)+.45*exhale-.09*study;
  p.earL+=.25*inhale-.18*draw+.23*delight+.5*press;
  p.earR+=.19*inhale+.29*exhale+.18*draw+.48*press;
  p.bow-=.16*exhale+.15*press;
  p.mouth+=.26*inhale+.335*exhale;
  p.round+=span(t,.031,.085,.22,.257);
  p.blink+=hit(t,.15,.05)+press+hit(t,kiss?.451:.591,.021);
  p.joy+=.17*exhale+.54*press+(question?.11:.97)*delight;
  p.wink+=question?0:hit(t,kiss?.512:.681,.031);
  p.worry+=question?.51*delight:0;
  p.alert+=.44*draw+.24*study;
  p.left+=.42*draw+.23*press;p.right+=.135*draw+.46*press;
  p.strokeR+=.32*draw*q.y/300;
  p.glint=2*t-1;
}

// Keep the fingertip at its target on the glass. Bend the rib behind the wrist as the tip passes the cheek.
export function writingWing(p,project){
  const point=inkTip(p.prop,p.frame);
  const tipX=867+(glass.x+point.x-867)/p.size,tipY=878+(glass.y+point.y-878)/p.size;
  const root=new Float32Array(6);
  project(504,985,274,root);
  const dx=root[0]-tipX,dy=root[1]-tipY,length=Math.max(1,Math.hypot(dx,dy));
  const nx=-dy/length,ny=dx/length;
  const arc=clamp((791-length)/688);
  const amount=clamp(p.trace);
  return (array,i,r)=>{
    const u=r.u,v=r.v,mid=r.web;
    const spread=(r.openY+799-r.edgeY)*(.57+.275*(1-arc));
    const wrist=smooth(.61,.99,u);
    const edge=1-smooth(0,.11,u),cap=v*edge*35;
    const trailing=spread+58*mid*v;
    const curve=mid*trailing-Math.sin(Math.PI*u)*(81+68*arc);
    const x=tipX+dx*u+curve*(.49*nx-.112*mid)+wrist*v*124+cap*(.47+v);
    const y=tipY+dy*u+curve*(.62*ny+.36)+cap*(1.6-v);
    const z=mix(859,root[2],u)+223*arc*Math.sin(u*Math.PI)-v*74;
    array[i]=mix(array[i],x,amount);
    array[i+1]=mix(array[i+1],y,amount);
    array[i+2]=mix(array[i+2],z,amount);
    array[i+5]*=1+amount*(.16*(1-u)-v*.2);
  };
}

// Follow the eraser even during a stroke. A substantial wipe interrupts drawing.
export function watchWipe(p,{wipe,erased,puppy},t){
  if(wipe.same)return;
  const watch=smooth(.7,.17,t-wipe.t);
  const age=t-(erased??Infinity);
  const stare=span(age,.39,.93,1.97,2.63);
  const follow=watch*(1-.58*stare);
  p.lookX=mix(mix(p.lookX,-.64+wipe.x*.69,follow),.075,stare);
  p.lookY=mix(mix(p.lookY,wipe.y,follow),-.15,stare);
  p.turn=mix(mix(p.turn,-.2+wipe.x*.122,follow),.014,stare);
  p.nod=mix(p.nod,wipe.y*.145,follow)-.066*stare;
  p.roll=mix(p.roll,-.155*wipe.y,follow)+.184*stare;
  p.blink=Math.max(p.blink,hit(age,.41,.15));
  p.joy*=1-stare;
  if(puppy&&p.trace<.1&&stare>0){
    p.roll-=.13*stare;
    puppyEyes(p,stare,age-.38);
    return;
  }
  p.alert+=.34*watch+.43*stare;
  p.worry+=.57*stare;
  p.mouth+=.17*stare;p.round+=.75*stare;
  p.earL-=.25*stare;p.earR+=.3*stare;
}
