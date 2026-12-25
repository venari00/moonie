import {smooth,clamp} from './surface.mjs';
import {blend,box,finish} from './accessories.mjs';
import {stitch,tangent,oval,shade} from './face.mjs';

const span=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);
const hit=(t,c,r)=>smooth(r,0,Math.abs(t-c));

// Two matching lines and a timed gap suggest a cue, not a confirmed chorus or musical drop. Retain only its
// name and timing, not the text.
export function accents(lines,phrases){
  const labels=lines.slice(0,800).map(l=>l.text.slice(0,300).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''));
  const found=new Map(),cues=[];
  let duet=false,jump=false;
  for(let i=1;i<labels.length&&(!duet||!jump);i++){
    const time=lines[i].t;
    if(!jump&&time>13&&time-phrases[i-1].end>6.8&&labels[i].length>3){
      cues.push({kind:'drop',at:time-.69});jump=true;
    }
    const a=labels[i-1],b=labels[i];
    if(duet||a===b||a.length<5||b.length<5||time-lines[i-1].t>8)continue;
    const pair=a+' '+b,start=lines[i-1].t;
    if(!found.has(pair))found.set(pair,start);
    else if(start-found.get(pair)>18&&(!jump||Math.abs(start-cues[0].at)>7)){
      cues.push({kind:'duet',at:start-1.52});duet=true;
    }
  }
  return cues;
}
// A seek past a cue discards it. Reopening lyrics does not reschedule it.
export function createChorus(){
  let previous=null,seen=new Set(),offered=-100;
  return {
    reset(){previous=null;seen.clear();offered=-100;},
    next(score,position,now,ready,energetic,chance){
      const last=previous;previous=position;
      if(last===null||position<last||position-last>.29)return;
      for(const cue of score.cues){
        if(seen.has(cue.kind)||last>cue.at||position<cue.at)continue;
        seen.add(cue.kind);
        if(!ready||now-offered<17||cue.kind==='drop'&&!energetic||!chance())continue;
        offered=now;return cue.kind;
      }
    }
  };
}
export const numbers={duet:5.75,drop:2.04,favourite:4.98,oneMore:4.01};
export function musicalPose(p,kind,t){
  const show=span(t,.014,.18,.764,.983),held=span(t,.093,.247,.704,.888);
  const swing=Math.sin(8*Math.PI*t);
  switch(kind){
    case 'duet':{
      const lift=span(t,.173,.28,.709,.866);
      p.item=show;p.adjust=lift;p.write=span(t,.145,.238,.678,.834);
      p.lookX-=.47*(show-lift);p.lookY-=.38*lift;
      p.roll+=.119*held-.055*swing*show;p.turn-=.08*show;
      p.coverL+=.207*show;p.coverR+=.168*lift;
      p.nod+=.077*show*swing;p.earL+=.21*lift;
      p.alert+=.86*lift;p.wink+=hit(t,.682,.085);p.joy+=show;
      p.mouth+=.53*span(t,.105,.164,.204,.306)+.134*lift;break;
    }
    case 'drop':{
      // Allow two-thirds of a second for the joints to reach the cue.
      const down=span(t,.02,.156,.209,.32),up=hit(t,.375,.146);
      const flap=span(t,.276,.36,.642,.858),land=hit(t,.77,.102);
      p.squash+=.182*down-.087*up+.151*land;
      p.lift+=292*up+103*flap;
      p.bow+=.147*down-.136*up+.19*land;
      p.nod+=.176*down-.199*up+.171*land;
      p.roll+=.168*flap;p.earL+=.82*down-.39*up+.69*land;
      p.earR+=.71*down-.33*up+.64*land;
      p.left+=.94*flap;p.right+=.92*flap;
      p.strokeL+=.92*flap*Math.sin(41*t);p.strokeR+=.9*flap*Math.sin(41*t-.23);
      p.lookY-=show;p.mouth+=.72*flap;p.round+=.42*flap;
      p.blink+=down+.82*flap;p.joy+=held;break;
    }
    case 'favourite': {
      const betray=span(t,.287,.472,.676,.872),caught=hit(t,.694,.126);
      p.turn+=.166*show;p.roll+=.092*show;p.alert-=.832*show;
      p.lookX+=.89*show-1.82*caught;p.lookY+=.91*caught;
      p.coverL+=.349*held;p.coverR+=.31*held-.299*betray;
      p.right+=betray*(.27+.177*Math.cos(53*t));p.strokeR+=.72*betray*Math.sin(53*t);
      p.bow+=.079*betray*Math.cos(53*t);
      p.joy+=.79*caught;p.blink+=hit(t,.824,.075);break;
    }
    case 'oneMore':
      p.item=show;p.coverL+=.144*show;p.coverR+=.155*show;
      p.nod+=.09*held;p.lookY-=.86*held;p.please+=.93*held;p.worry+=.75*held;
      p.earL+=.56*held;p.earR+=.42*held;
      p.roll-=.154*held;p.lift+=54*hit(t,.224,.094);p.joy+=.56*held;
      p.blink+=hit(t,.226,.047)+hit(t,.754,.053);break;
  }
}

function mic(c,x,y,angle,size,rose){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);
  const trim=blend(c,-86,0,172,10,['#6f3624','#e6a356','#fff2bc','#c87332','#783323']);
  const handle=blend(c,-73,0,137,0,rose?['#491224','#df5f7e','#982346','#381527']:['#211928','#79627b','#443048','#140e1d']);
  c.beginPath();c.moveTo(-50,-46);c.lineTo(50,-46);c.lineTo(33,223);c.lineTo(-32,223);
  c.closePath();finish(c,handle,'#451321',9);
  box(c,-36,196,72,24,8,trim);
  box(c,-59,16,118,38,11,trim,'#49202c',7);
  oval(c,0,-92,93,103,shade(c,-26,-149,151,'#fff8d1','#edb370','#632830'));
  stitch(c,11,'#491622');c.save();c.clip();
  for(let j=-8;j<=8;j++){
    c.beginPath();c.moveTo(-116,j*22-149);c.lineTo(116,j*22-14);stitch(c,5,'#532538b3');
    c.beginPath();c.moveTo(-116,j*22-14);c.lineTo(116,j*22-149);stitch(c,5,'#532538b3');
  }
  c.restore();box(c,-102,-107,204,26,12,trim,'#4e2026',6);c.restore();
}
function duet(c,project,p){
  const a=clamp(p.item),up=clamp(p.adjust);
  c.save();c.globalAlpha=a;
  tangent(c,project,861,1232+186*(1-a),571,0,1);
  mic(c,-296-19*up,-45+.35*p.nod,.61+.135*up,.951,false);
  c.globalAlpha=a*clamp(p.write);
  mic(c,318-96*up,131-99*up,-.38-.189*up,.69+.684*up,true);
  c.restore();
}

const shapes={
 O:'M61 8 C5 -22 -18 82 26 91 C71 103 89 19 61 8',
 N:'M7 87 L12 4 L64 88 L70 4',
 E:'M64 6 L11 8 L6 89 L65 86 M11 47 L51 45',
 M:'M4 90 L12 8 L42 56 L74 4 L78 86',
 R:'M9 86 L14 6 C85 -12 93 49 17 45 L69 88',
 '?':'M7 23 C20 -11 81 2 52 32 Q31 47 30 58 M28 87 L29 87'
};
let ink;
function sign(c,project,p){
  const a=clamp(p.item);
  c.save();c.globalAlpha=a;tangent(c,project,853,1324+192*(1-a),571,0,1);
  c.rotate(-.183*p.roll+.276*(1-a));
  box(c,-321,-177,644,351,31,blend(c,43,-202,100,375,['#ffedbc','#fffbe7','#ecd29b']),'#814136',12);
  box(c,-296,-154,594,301,24,'#fff2ce','#d7a979',7);
  ink??=Object.fromEntries(Object.entries(shapes).map(([k,d])=>[k,new window.Path2D(d)]));
  for(const [text,y]of [['ONE',-123],['MORE?',10]]){
    c.save();c.translate(-text.length*51,y);c.scale(1.112,1.23);
    c.lineWidth=16.5;c.lineJoin=c.lineCap='round';c.strokeStyle='#5d2638';
    for(const glyph of text){c.stroke(ink[glyph]);c.translate(92,-1.5);}
    c.restore();
  }
  c.restore();
}
export const stageProps={duet,oneMore:sign};
