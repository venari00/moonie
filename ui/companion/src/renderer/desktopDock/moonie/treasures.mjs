import {clamp,mix,smooth} from './surface.mjs';
import {blend,box,finish} from './accessories.mjs';
import {oval,shade,stitch,tangent} from './face.mjs';

function ring(c,x,y,r,brass){
  oval(c,x,y,r,r,'#e9f9ff16');
  stitch(c,41,'#3f1c27');stitch(c,29,brass);stitch(c,5,'#ffe7be');
  c.beginPath();c.arc(x,y,r-35,3.36,4.59);stitch(c,17,'#fffef7a3');
  c.beginPath();c.arc(x,y,r-34,.31,.68);stitch(c,12,'#fff4dc9e');
}
function point(project,x,y,z){
  const v=new Float32Array(6);project(x,y,z,v);
  return {x:v[0],y:v[1]};
}
// The lens and mirror sample only the character canvas. No desktop pixels are read.
function loupe(c,project,p){
  const a=clamp(p.item),seam=p.prop==='seam',lift=clamp(p.adjust);
  const grip=point(project,432,1307,519);
  const target=seam?point(project,867,1430,346):{x:66,y:792};
  const r=137+48*lift+28*p.write;
  const x=mix(grip.x-104,target.x,lift),y=mix(grip.y+203,target.y,lift);
  const alpha=clamp(smooth(.119,.261,p.frame)*smooth(.955,.839,p.frame));
  c.save();c.globalAlpha=a;
  if(!seam){
    const f=1.5+Math.sin(35*p.frame)*.54;
    oval(c,target.x,target.y,54*f,54*f,shade(c,target.x,target.y,54*f,'#dfffffcf','#8ff5ff00'));
    c.fillStyle='#acffff';c.fillRect(target.x-16,target.y-16,32,32);
  }
  c.globalAlpha*=alpha;
  const gold=blend(c,x-101,y-178,232,343,['#b66023','#ffdeb1','#fff3bc','#c27129','#ffcf76']);
  const toward=clamp(r/Math.max(1,Math.hypot(x-grip.x,y-grip.y)));
  c.beginPath();c.moveTo(mix(x,grip.x,toward),mix(y,grip.y,toward));c.lineTo(grip.x,grip.y);
  stitch(c,93,'#421b2c');stitch(c,73,gold);stitch(c,49,'#41263d');
  oval(c,grip.x,grip.y,50,49,gold);
  c.restore();
  c.save();c.globalAlpha=a*alpha;
  if(seam){
    c.save();c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
    const m=c.getTransform(),cr=(88-21*p.write)*m.a;
    c.drawImage(c.canvas,x*m.a+m.e-cr,y*m.d+m.f-cr,2*cr,2*cr,x-r,y-r,r*2,r*2);
    c.restore();
  }else{
    oval(c,x,y,r,r,shade(c,x-35,y-63,r*1.19,'#6d78938a','#4b457688','#242240c9'));
    if(lift>.64){
      c.fillStyle='#c1ffff';const side=24+14*p.write;c.fillRect(x-side,y-side,2*side,2*side);
      c.fillStyle='#65e7ff';c.fillRect(x+side,y-side,side*.53,2*side);
    }
  }
  ring(c,x,y,r,gold);c.restore();
}
function portrait(c,project,p,image){
  const a=clamp(p.item);
  const snap=point(project,867,864,461);
  const base=c.getTransform();
  c.save();c.globalAlpha=a;
  tangent(c,project,1176,1191+170*(1-a)-38*p.write,586,0,.922);
  c.rotate(.31+p.write*.063);
  const brass=blend(c,-88,-163,180,436,['#fff7bb','#d3863e','#ffe3a1','#94352a','#ffbd79']);
  box(c,-48,85,96,206,44,brass,'#742c2d',9);
  c.save();c.beginPath();c.arc(0,0,168,0,Math.PI*2);c.clip();
  c.scale(-1,1);c.rotate(-.1);
  const r=401*base.a;
  c.drawImage(c.canvas,snap.x*base.a+base.e-r,snap.y*base.d+base.f-r,r*2,r*2,-172,-172,344,344);
  c.restore();
  ring(c,0,0,163,brass);c.restore();
  c.save();c.globalAlpha=a;
  tangent(c,project,592,1225+169*(1-a)+35*p.write,589,0,.93);
  c.rotate(-.316-.104*p.write-.18*(1-a));
  box(c,-172,-219,352,441,17,'#ffedda','#916360',11);
  c.drawImage(image,0,0,1734,1734,-150,-196,307,313);
  c.beginPath();c.moveTo(-84,169);c.lineTo(74,169);stitch(c,12,'#cb8b83');
  c.restore();
}
function badge(c,project,p,image) {
  const lift=clamp(p.adjust),a=clamp(p.item);
  if(lift<.001)return;
  c.save();c.globalAlpha=a;
  tangent(c,project,575,524,540,0,1);c.rotate(-.395);
  const satin=blend(c,-52,2,104,0,['#151217','#4c4647','#211f23','#141216','#0f0e10']);
  box(c,-61,-56,119,115,37,satin,'#171417',7);
  c.beginPath();c.moveTo(-41,24);c.quadraticCurveTo(22,-6,44,36);stitch(c,9,'#1b1718');
  c.beginPath();c.moveTo(-38,-33);c.quadraticCurveTo(-48,0,-34,36);
  stitch(c,7,'#656065');
  c.restore();
  c.save();c.globalAlpha=a;
  const tap=p.write;
  const x=mix(575,866+13*tap,lift),y=mix(524,1211+12*tap,lift);
  tangent(c,project,x,y-49*Math.sin(lift*Math.PI),540+132*lift,0,1+lift*1.32);
  c.rotate(-.34*lift+.129*tap);
  oval(c,0,5,78,74,shade(c,0,1,74,'#501026b0','#63203404'));
  c.beginPath();c.moveTo(4,-50);c.bezierCurveTo(-39,-48,-57,-15,-47,17);
  c.bezierCurveTo(-36,61,26,65,47,3);c.lineTo(44,1);
  c.bezierCurveTo(12,38,-52,-9,6,-46);c.closePath();
  c.clip();c.drawImage(image,502,454,147,142,-73,-70,147,142);
  c.restore();
  if(Math.abs(tap)>.001){
    c.save();c.globalAlpha=a*smooth(.34,.384,p.frame)*smooth(.657,.606,p.frame);
    tangent(c,project,x+92+61*tap,y+14-44*tap,677,0,1);
    c.rotate(-.53+tap*.139);
    box(c,-74,-71,147,147,25,'#788fc8','#2c3052',9);
    box(c,-53,-56,106,101,19,'#b7c9ee');
    c.restore();
  }
  const flare=smooth(.064,0,Math.abs(p.frame-.686));
  if(flare>.02){
    c.save();tangent(c,project,x-54,y-77,681,0,1);
    c.globalAlpha=flare*a;c.scale(flare,flare);c.rotate(12*p.frame);
    oval(c,0,0,118,118,shade(c,0,0,118,'#ffed8fc2','#f8a43600'));
    c.beginPath();c.moveTo(0,-91);
    for(let i=0;i<4;i++){c.quadraticCurveTo(0,0,91,0);c.rotate(Math.PI/2);}
    finish(c,'#fff8d8');c.restore();
  }
}
export function knock(c,project,p){
  for(const start of [.335,.51]){
    const t=(p.frame-start)*6.2;
    if(t<0||t>1)continue;
    c.save();c.globalAlpha=clamp(Math.sin(Math.PI*t)*p.item);
    c.translate(731,975);
    c.beginPath();c.arc(0,0,76+177*t,0,Math.PI*2);
    stitch(c,9,'#ffead369');
    for(let i=0;i<3;i++){
      c.rotate(.8);
      c.beginPath();c.moveTo(-94-56*t,0);c.lineTo(-174-54*t,0);
      stitch(c,19,'#ffdea5');
    }
    c.restore();
  }
}
export const treasures={gold:badge,photo:portrait,pixel:loupe,seam:loupe};
