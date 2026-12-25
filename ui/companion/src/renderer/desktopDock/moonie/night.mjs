import {oval,shade,stitch,tangent} from './face.mjs';
import {blend,box,finish} from './accessories.mjs';
import {clamp,mix,smooth} from './surface.mjs';

function twinkle(c,x,y,r,angle=0){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r);
  oval(c,0,0,2,2,shade(c,0,0,2,'#ffe4a3af','#ffd08842','#ffbe6700'));
  c.beginPath();c.moveTo(0,-1);
  for(let i=0;i<4;i++){
    c.quadraticCurveTo(0,0,1,0);c.rotate(Math.PI*.5);
  }
  finish(c,'#fff7c0','#ffc16e',.12);c.restore();
}
export function orbit(c,project,p){
  const a=clamp(p.moons);
  c.save();tangent(c,project,804,-91,161,0,1);
  c.rotate(-p.roll*.81);
  for(let i=0;i<3;i++){
    const angle=p.orbit+i*Math.PI*2/3;
    const z=(Math.cos(angle)+1)*.5;
    const x=Math.sin(angle)*491,y=(z-.48)*212;
    const r=(71+42*z)*(.52+.48*a);
    c.save();c.translate(x,y);c.rotate(-.08+.34*Math.sin(angle+.94));
    c.scale(r,r);c.globalAlpha=a*(.63+.37*z);
    oval(c,0,0,1.74,1.74,shade(c,0,0,1.74,'#ffcc71a9','#ffad493e','#ff8d2900'));
    c.beginPath();c.moveTo(.31,-.96);
    c.bezierCurveTo(-.64,-1.1,-1.22,-.18,-.83,.55);
    c.bezierCurveTo(-.42,1.25,.7,1.16,.98,.21);
    c.bezierCurveTo(.3,.8,-.66,-.31,.31,-.96);
    c.closePath();
    finish(c,blend(c,-.6,-1.02,1.27,1.92,['#fff5b7','#ffd670','#b85b19','#fff5a3','#f29d41']),'#82360f',.082);
    c.beginPath();c.moveTo(-.08,-.81);c.bezierCurveTo(-.68,-.69,-.93,-.14,-.67,.43);
    stitch(c,.115,'#fffbe3');
    c.restore();
  }
  c.restore();
}
function halo(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,851,288,386,0,1);
  c.rotate(-p.roll*.72);
  const n=7;
  for(let i=0;i<n;i++){
    const f=p.frame*7+i*Math.PI*2/n;
    twinkle(c,Math.sin(f)*482,Math.cos(f)*136,65+Math.cos(f)*23,f*.43);
  }
  c.restore();
}
function confetti(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,704,151,317,0,1);
  for(let i=0;i<24;i++){
    const t=clamp((p.frame-.17-((i*93)%29)*.008)*1.62);
    if(!t||t>=1)continue;
    const x=867*Math.sin(6.92*i)*Math.sqrt(t)+32*Math.sin(i+21*t);
    const y=717+793*t*t-(3191-i*30)*t*(1-t);
    c.save();c.translate(x,y);c.rotate(i+17*t);
    box(c,-14,-39,33,71,7,['#ffd879','#fcb4c4','#c597ff','#67c5ca'][i%4]);c.restore();
  }
  c.restore();
}
function sprite(c,project,p) {
  c.save();
  const t=p.frame,shoot=p.prop==='meteor';
  const arc=4*Math.PI*t;
  const crossing=smooth(.16,.79,t);
  const x=shoot?mix(1306,-486,crossing):686+Math.sin(arc)*709;
  const y=shoot?mix(-110,652,crossing):426-Math.sin(2*arc)*227;
  const q=t*57;
  c.globalAlpha=clamp(p.item);
  if(shoot){
    const trailing=smooth(.06,.32,crossing)*smooth(1,.78,crossing);
    const length=42+495*trailing;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+length,y-length*.38);c.lineTo(x+61,y+35);c.closePath();
    finish(c,blend(c,x,y,length*.88,-length*.34,['#fff4c5','#fa9375ae','#df4e5800']));
    twinkle(c,x,y,121,.37+q*.36);
  }else if(p.prop==='catch'){
    for(let i=0;i<4;i++)twinkle(c,x-86*Math.cos(arc*i),y+19*i,118-i*25,q*.07+i);
  }else{
    c.translate(x,y);c.rotate(.3*Math.sin(q*.26)-Math.cos(arc)*.45);
    oval(c,0,0,191,191,shade(c,0,0,191,'#ffe690b3','#ffdc9a3e','#ffd78500'));
    for(const s of [-1,1]){
      c.save();c.scale(s*(.28+.73*Math.cos(q)**2),1);
      const silk=blend(c,0,-76,91,0,['#f1b16f','#ffeaa8','#fff8d3']);
      c.beginPath();c.moveTo(0,-12);c.bezierCurveTo(42,-98,156,-121,111,-30);
      c.quadraticCurveTo(89,6,65,7);c.bezierCurveTo(143,59,29,106,0,19);
      c.closePath();finish(c,silk,'#edac76',6);
      oval(c,73,-36,16,16,'#c37442');oval(c,74,-35,8,8,'#ffd88c');
      c.beginPath();c.moveTo(0,-37);c.quadraticCurveTo(4,-69,42,-77);
      stitch(c,8,'#fff1bd');c.restore();
    }
    oval(c,0,0,18,52,'#6d3729');oval(c,-4,-5,9,38,'#ffe793');
  }
  c.restore();
}
function secondShadow(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item)*.91;
  c.translate(531-142*p.frame,1581);c.scale(1,.27);
  oval(c,0,0,641,550,shade(c,0,0,609,'#170b1ede','#2b152e6a','#24152b00'));
  for(const s of [-1,1]){
    c.save();c.scale(s,1);
    c.beginPath();c.moveTo(0,-264);c.lineTo(283,-622);
    c.quadraticCurveTo(391,-218,285,96);c.lineTo(0,60);c.closePath();
    finish(c,'#24152571');c.restore();
  }
  c.restore();
}
function roost(c,project,p) {
  c.save();
  c.globalAlpha=smooth(.79,.991,p.invert);
  const edge=blend(c,0,38,0,62,['#805029','#ffecb2','#e39f4b','#704134']);
  box(c,404,47,914,37,19,edge,'#582d21',7);
  for (const x of [400,1321])oval(c,x,65,42,42,shade(c,x-14,49,51,'#fffce7','#ffcd7a','#935120'));
  for(const x of [697,1038]) {
    for(let j=-1;j<=1;j++){
      const grip=new Float32Array(6);
      project(x+j*45,1526,100,grip);
      c.beginPath();c.moveTo(grip[0],grip[1]);c.quadraticCurveTo(x+j*52,11,x+j*41-27,56);
      stitch(c,34,'#42091c');stitch(c,19,'#921634');
    }
  }
  c.restore();
}
function coffeeCup(c,t,cream){
  const enamel=blend(c,-144,0,302,0,cream?['#866253','#fff8e4','#ffebc2','#94634b']:['#391b37','#704360','#472440','#311331']);
  const trim=blend(c,-172,0,338,0,['#a86c46','#ffe29c','#fff5d1','#e39e4a','#7d472d']);
  for(let i=0;i<3;i++){
    const u=t*1.1+i*.35;
    const v=u-Math.floor(u),x=(i-1)*61;
    c.save();c.globalAlpha*=Math.sin(Math.PI*v)*.77;
    c.beginPath();c.moveTo(x,-146-v*89);
    c.bezierCurveTo(x-57,-189-v*105,x+71,-203-v*123,x+26,-259-v*132);
    stitch(c,17,'#fff1d7');c.restore();
  }
  oval(c,0,102,186,39,enamel);stitch(c,11,trim);
  c.beginPath();c.moveTo(119,-60);c.bezierCurveTo(263,-119,247,53,89,51);
  stitch(c,46,enamel);stitch(c,14,trim);
  c.beginPath();c.moveTo(-147,-105);c.bezierCurveTo(-141,126,-63,95,0,108);
  c.bezierCurveTo(113,111,140,26,146,-105);c.closePath();
  finish(c,enamel,trim,9);
  oval(c,0,-104,145,41,'#4d271f');stitch(c,12,trim);
  oval(c,-11,-97,108,23,'#ae6242');oval(c,3,-101,73,15,'#ffe2ae');
  c.beginPath();c.arc(-13,-4,54,.135,4.83);c.bezierCurveTo(-37,-17,1,13,46,2);finish(c,trim);
}
function coffee(c,project,p) {
  const seconds=p.frame*19.6;
  const drop=smooth(14.1,15.96,seconds);
  const sip=smooth(15.92,16.64,seconds)*smooth(18.47,17.55,seconds);
  c.save();c.globalAlpha=clamp(p.item);
  const at=new Float32Array(6);
  project(604,1305,597,at);
  // Share the tray's bank angle between both cups on approach. Remove the pale cup first.
  if(seconds<15.16){
    const other=new Float32Array(6);
    project(1051,1347,651,other);
    c.save();
    c.globalAlpha*=smooth(15.16,14.11,seconds);
    c.translate((at[0]+other[0])*.5,(at[1]+other[1])*.5+124+drop*196);
    c.rotate(Math.atan2(other[1]-at[1],other[0]-at[0]));
    const gold=blend(c,-467,0,915,0,['#884226','#ffe69b','#cd8740','#fff0b4','#77311e']);
    for(const sign of [-1,1]){
      c.beginPath();c.moveTo(sign*429,0);
      c.bezierCurveTo(sign*490,-125,sign*384,-294,sign*264,-345);
      stitch(c,41,'#401020');stitch(c,25,'#9d1b36');stitch(c,6,gold);
    }
    oval(c,0,6,475,69,'#471429');stitch(c,17,gold);
    box(c,-475,-4,950,64,29,'#792035',gold,14);
    box(c,-48,-18,96,86,39,gold,'#712820',9);
    oval(c,0,16,21,22,'#a21636');
    c.restore();
  }
  c.save();c.translate(mix(at[0],-168,drop),mix(at[1],1494,drop)-102*Math.sin(drop*Math.PI));
  c.rotate((1-drop)*.067*Math.cos(seconds*8));
  c.scale(-1,1);coffeeCup(c,seconds,true);c.restore();
  c.save();tangent(c,project,1051-sip*146,1347-sip*247,651,0,1);
  c.rotate(-.21*sip+.05);coffeeCup(c,seconds+.22,false);c.restore();
  c.restore();
}
export function sparkle(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,945,1009,693,0,1);
  twinkle(c,0,0,91*smooth(.66,.73,p.frame)*smooth(.92,.75,p.frame),p.frame*11);
  c.restore();
}
export const night={moth:sprite,meteor:sprite,catch:sprite,midnight:confetti,magus:halo,
  shadow:secondShadow,roost,coffee};
