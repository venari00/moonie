import {clamp, smooth} from './surface.mjs';
import {blend, box} from './accessories.mjs';
import {oval, shade, stitch, tangent} from './face.mjs';

// Use the RMS level, not microphone samples or words. The head follows speech more slowly than the ear.
export function createListener() {
  let level=0,last=-100,onset=-100,heard=-100,first=true;
  function reset(){
    level=0;last=onset=heard=-100;first=true;
  }
  function listen(rms,t){
    const v=Number.isFinite(rms)?Math.max(0,rms):0;
    if(v>.013){
      if(t-heard>.53){first=heard===-100;onset=t;}
      heard=t;
    }
    level=Math.max(level*Math.exp((last-t)*9.3),clamp((Math.sqrt(v)-.045)*2.49));
    last=t;
    return onset===t;
  }
  function pose(p,state,elapsed,t,reduced=false){
    const processing=state==='processing',live=state==='recording';
    const strength=reduced?0:level*Math.exp(Math.min(0,last+.058-t)*8);
    const age=t-onset;
    const pop=smooth(0,.11,age)*smooth(.66,.19,age)*(first?1:.46);
    const entry=smooth(0,.1,elapsed)*smooth(.32,.13,elapsed);
    const tilt=Math.sin(elapsed*2.22+.14*Math.sin(elapsed*1.63));
    p.mic=1;p.voice=strength;p.rec=live?1:0;p.think=processing?1:0;
    p.chime=processing&&!reduced?elapsed:0;
    p.scan=live&&!reduced?elapsed:null;
    if(processing){
      p.turn=-.155;p.roll=-.147;p.lookX=-.8+.24*Math.sin(elapsed*5.9);
      p.lookY=-.85;p.earR=.22+.18*Math.sin(elapsed*4);p.earL=-.13;
      p.nod=-.052+.057*Math.cos(elapsed*5);p.worry=.48;
      p.glint=clamp(elapsed%3.6)*2-1;
      p.left=.109+.057*Math.sin(elapsed*3.28);
      return;
    }
    const raise=live?.65:0;
    p.lookY=live?-.54+.28*strength:-.28;
    p.turn=-.14-.065*pop;p.lookX=-.66-.29*pop;
    p.roll=-.045-.093*raise+.053*tilt-.103*pop;
    p.nod=-.074+.136*strength-.132*pop+.121*entry*(live?.28:1);
    p.lean=-43*pop-21*strength;
    p.alert=.36+raise*.59+.47*pop+.26*strength;
    p.earL=-.16-.28*pop+.31*strength+.073*tilt;
    p.earR=.22-.21*raise-.28*pop+.19*strength-.057*tilt;
    p.bow=-.09*strength+.18*entry;
    p.mouth=first?.24*pop:0;p.round=pop;
    p.joy=.14+.54*strength+.22*pop;
    p.left=.097+.056*strength;p.right=.026+.111*strength+.28*pop;
    p.lift+=39*pop;p.squash+=.044*entry-.048*pop;
    p.breath+=.018*strength;
  }
  return {reset,listen,pose};
}

// The lamp stays on for the whole recording. Only the grille follows the audio level.
export function microphone(c,project,p){
  const m=clamp(p.mic);
  if(m<.003)return;
  const live=clamp(p.rec),think=clamp(p.think),level=clamp(p.voice);
  c.save();
  tangent(c,project,404+172*(1-m),1250+228*(1-m)-16*level,526,-65,1);
  c.globalAlpha=m;
  c.rotate(-p.roll*.4-.105-.32*(1-m)-.045*level);
  const gold=blend(c,-133,0,269,0,['#704326','#f5be65','#fffadc','#ffcc79','#9a592e','#ffdb91']);
  const black=blend(c,-115,0,233,0,['#191219','#504049','#34282e','#151117','#29191d']);
  oval(c,25,75,242,248,shade(c,39,66,230,'#320410ca','#43071500'));
  box(c,-28,59,56,156,19,gold,'#391321',11);
  box(c,-111,177,222,48,24,gold,'#381c1b',10);
  c.beginPath();c.moveTo(-151,-78);c.lineTo(-151,-9);
  c.bezierCurveTo(-151,176,151,176,151,-9);c.lineTo(151,-78);
  stitch(c,56,'#301921');stitch(c,34,gold);
  box(c,-114,-236,228,318,107,gold,'#38191d',12);
  for(let j=-2;j<=2;j++){
    const w=91-Math.abs(j)**2*6;
    box(c,-w,-114+j*42,2*w,22,11,black);
  }
  box(c,-10,-199,20,193,10,gold);
  oval(c,-145,-70,26,25,gold);oval(c,145,-70,26,25,gold);
  oval(c,0,38,43,43,'#491d21');
  const lit=live>.55?'#ff2537':think>.5?'#ffca67':'#fbe4a7';
  oval(c,0,38,33,33,shade(c,-9,24,44,'#fffbd1',lit,live>.5?'#bc0025':'#b66a30'));
  if(live>.02){
    c.save();
    c.globalAlpha=m*live*(.4+.59*level);
    oval(c,0,38,106,106,shade(c,0,38,106,'#ff4935ab','#ff2a4100'));
    c.globalAlpha=m*live;
    for(let i=0;i<2;i++){
      const r=215+i*73, a=.11+level*(i===0?.48:.34);
      c.beginPath();c.arc(0,-80,r,Math.PI-a,Math.PI+a);
      stitch(c,32,'#471225aa');stitch(c,21-i*4,i===1?'#ffd693':'#fff5d4');
    }
    c.restore();
  }
  if(think>.01){
    c.globalAlpha=m*think;
    for(let i=0;i<3;i++){
      const s=28+13*Math.cos(p.chime*6-i*1.77);
      oval(c,-107+i*97,-319,s,s,'#ffdf96');
    }
  }
  c.restore();
}
