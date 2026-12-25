import {oval,shade,stitch,tangent} from './face.mjs';
import {blend,box,finish} from './accessories.mjs';
import {clamp,smooth} from './surface.mjs';

function pom(c,x,y,r,color) {
  const gradient=shade(c,x-r*.32,y-r*.35,r*1.38,'#fffff9','#f3ebea',color);
  for(let i=0;i<19;i++){
    const angle=i*2.4;
    oval(c,x+Math.cos(angle)*r*.76,y+Math.sin(angle)*r*.76,.28*r,.28*r,gradient);
  }
  oval(c,x,y,r*.9,r*.9,gradient);
}
function cap(c,project,p){
  const red=p.prop==='festive',t=p.frame;
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,997,495-128*(1-p.item),334,14,.94);
  c.rotate(.138-.19*p.earR);
  const velvet=blend(c,-301,-42,637,-35,red?['#730824','#e32a4a','#991434','#540421']:['#261331','#704d8c','#442b5e','#241732']);
  const y=-199+42*Math.sin(t*10)+107*p.roll;
  c.beginPath();c.moveTo(-289,10);
  c.bezierCurveTo(-251,-290,-146,-414,76,-411);
  c.bezierCurveTo(246,-403,424,-339,465,y);
  c.quadraticCurveTo(354,y-62,211,-241);c.lineTo(295,-11);
  c.closePath();finish(c,velvet,'#4b1a35',9);
  c.beginPath();c.moveTo(226,-185);c.quadraticCurveTo(201,-247,152,-292);
  stitch(c,25,'#2011295c');
  if(!red){
    c.beginPath();c.arc(-21,-203,77,-.26,4.97);c.bezierCurveTo(-45,-183,23,-142,55,-223);
    finish(c,'#ffda80','#a0754f',7);
    for(const [x,y] of [[-156,-134],[100,-314],[117,-150],[-108,-325]])oval(c,x,y,11,11,'#f8edce');
  }
  pom(c,454,y+25,81,'#b29eaf');
  const wool=blend(c,-307,0,599,0,['#c8b6c0','#fffcf7','#fff5e7','#ccbac5','#938595']);
  c.beginPath();c.moveTo(-289,13);c.quadraticCurveTo(-357,-19,-276,-116);
  c.quadraticCurveTo(-97,-141,270,-111);c.quadraticCurveTo(355,-5,295,24);
  c.quadraticCurveTo(56,1,-289,13);c.closePath();finish(c,wool,'#986b76',8);
  for(let i=-11;i<=11;i++){
    c.beginPath();c.moveTo(24*i,-97);c.quadraticCurveTo(25*i-9,-66,25*i,-11);stitch(c,7,'#75425620');
  }
  c.restore();
}
function weather(c,project,p){
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,857,311,318,0,1);
  c.rotate(-p.roll*.72);
  const umbrella=p.prop==='rain',w=umbrella?616:372;
  const top=umbrella?-148:-68;
  for(let i=0;i<14;i++){
    const x=w*(i/6.5-1);
    const y=(p.frame*7+.41*i)%1;
    if(umbrella&&Math.abs(x)<492)continue;
    c.beginPath();c.moveTo(x+61-y*61,top+48+y*(umbrella?697:244));
    c.lineTo(x+41-y*61,top+114+y*(umbrella?697:244));stitch(c,18,'#a1dcffb5');
  }
  if(umbrella){
    c.save();c.translate(-168,0);c.rotate(.11*Math.sin(p.frame*10));
    const gold=blend(c,-168,0,0,1065,['#ffe097','#9f6446','#fff4bb','#c88439']);
    c.beginPath();c.moveTo(5,-267);c.lineTo(-78,-154);c.lineTo(-226,864);
    c.bezierCurveTo(-267,1092,-14,1064,-46,919);
    stitch(c,51,'#4b212c');stitch(c,33,gold);
    for(let i=0;i<4;i++){
      const x=-w+i*w/2;
      const color=blend(c,x,16,264,-233,i%2?['#543363','#bf5490','#fcb4bf']:['#701c42','#bc244b','#fe757c']);
      c.beginPath();c.moveTo(x,34);c.quadraticCurveTo(x+w*.24,-108,x+w/2,34);
      c.quadraticCurveTo((x+w/2)*.94,-266,5,-242);
      c.quadraticCurveTo(x*.94,-266,x,34);
      c.closePath();finish(c,color,'#83324d',8);
      c.beginPath();c.moveTo(x,34);c.quadraticCurveTo(x+w*.24,-108,x+w/2,34);
      stitch(c,12,'#ffd588');
    }
    oval(c,5,-242,31,25,gold);c.restore();
  }else{
    for(const [x,y,r] of [[-182,-49,112],[166,-44,131],[3,-105,167],[27,-32,128]]){
      const puff=shade(c,x-28,y-r*.62,r*1.67,'#fffbeb','#cdcce1','#777093','#454065');
      oval(c,x,y,r,r*.85,puff);
    }
  }
  c.restore();
}
function comfort(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item);tangent(c,project,862,1178,551,0,1);
  const wool=blend(c,-329,0,644,53,['#344461','#418694','#afd6c4','#45828d','#2f3e58']);
  c.beginPath();c.moveTo(-431,-86);c.quadraticCurveTo(4,5,424,-78);
  c.quadraticCurveTo(473,48,426,117);c.quadraticCurveTo(0,218,-425,136);
  c.quadraticCurveTo(-486,75,-431,-86);c.closePath();finish(c,wool,'#1f253d',13);
  for(let i=-13;i<=13;i++){
    c.beginPath();c.moveTo(i*31,-59+42*Math.cos(i/8));
    c.quadraticCurveTo(i*34-26,34,i*31,104+38*Math.cos(i/8));stitch(c,11,'#1c314531');
  }
  c.translate(208,63);c.rotate(-.29+.12*Math.sin(p.frame*12));
  box(c,-91,-57,171,359,24,wool,'#213149',12);
  for(let i=0;i<7;i++){
    c.beginPath();c.moveTo(-79+i*23,295);c.lineTo(-92+i*23,346);stitch(c,14,'#77b8bc');
  }
  box(c,-107,-79,205,162,66,wool,'#2c415a',9);c.restore();
}
function disguise(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,867,1030,645,0,1);c.rotate(.154*Math.sin(p.frame*36));
  const silk=blend(c,0,-64,0,159,['#130f1a','#44313b','#1c141d','#100913']);
  for(const side of [-1,1]){
    c.save();c.scale(side,1);
    c.beginPath();c.moveTo(0,-30);
    c.bezierCurveTo(84,-139,140,118,238,-34);c.bezierCurveTo(241,112,37,118,0,40);
    c.closePath();finish(c,silk,'#100911',10);c.restore();
  }
  oval(c,0,-41,65,67,shade(c,-15,-72,112,'#ffe3b6','#e59878','#8b4051'));c.restore();
}
export function lightning(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item)*smooth(.1,.31,p.frame)*smooth(.78,.49,p.frame);
  tangent(c,project,502,705,592,0,1);
  if(p.prop==='storm')c.translate(371,-432);
  c.beginPath();c.moveTo(7,-222);c.lineTo(131,-222);c.lineTo(16,-24);
  c.lineTo(122,-30);c.lineTo(-54,221);c.lineTo(-20,37);c.lineTo(-116,39);c.closePath();
  finish(c,'#ffd054','#fff3c8',16);c.restore();
}
export const seasons={festive:cap,sleepycap:cap,rain:weather,raincloud:weather,storm:weather,cold:comfort,masked:disguise};
