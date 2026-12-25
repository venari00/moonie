import {oval,shade,stitch,tangent} from './face.mjs';
import {blend,box,finish,held} from './accessories.mjs';
import {clamp} from './surface.mjs';

function kernel(c,x,y,r) {
  c.save();c.translate(x,y);c.scale(r/51,r/51);
  for(let i=0;i<3;i++) {
    c.rotate(2.17);
    const corn=shade(c,15,-26,61,'#fffce1','#fff2ae','#c57626');
    oval(c,18,-12,37,32,corn);
  }
  oval(c,0,0,13,11,'#df9d4c');c.restore();
}
function popcorn(c,project,p) {
  c.save();held(c,project,p,p.item);
  c.rotate(.05);c.translate(0,61-p.adjust*224);
  const paper=blend(c,-271,0,552,0,['#a55240','#fedaa4','#fffdda','#f8d49c','#ab6240']);
  const red=blend(c,-270,0,548,0,['#681326','#bc192b','#f35246','#c32131','#751529']);
  c.beginPath();c.moveTo(-266,-136);c.lineTo(266,-136);c.lineTo(210,163);
  c.quadraticCurveTo(0,207,-210,163);c.closePath();finish(c,red,'#571826',10);
  for(let i=-3;i<=3;i++) {
    const x=i*74;
    c.beginPath();c.moveTo(x-16,-131);c.lineTo(x+16,-131);
    const y=178-Math.abs(i)*5;
    c.lineTo((x+16)*.79,y);c.lineTo((x-16)*.79,y);c.closePath();finish(c,paper);
  }
  oval(c,0,-128,261,58,'#622130');
  for(let i=0;i<27;i++){
    const x=(i%9-4)*(48+3*Math.floor(i/9))+12*Math.sin(1.79*i);
    const top=32*Math.cos(x*.006);
    kernel(c,x,-188+Math.floor(i/9)*34-top+Math.cos(5*i)*18,49+7*Math.sin(i*8.05));
  }
  c.beginPath();c.moveTo(-257,-136);c.quadraticCurveTo(0,-44,257,-136);
  stitch(c,32,'#8a3630');stitch(c,21,paper);
  oval(c,0,35,104,86,'#a31228');stitch(c,13,paper);
  c.save();c.translate(0,34);
  for(let i=0;i<5;i++){
    c.rotate(Math.PI*.4);c.beginPath();c.moveTo(-18,-14);c.lineTo(0,-67);c.lineTo(18,-14);
    finish(c,'#ffe7a0');
  }
  oval(c,0,0,27,27,'#ffe7a0');c.restore();c.restore();
}
export function snack(c,project,p) {
  const hand=clamp(p.write);
  if(hand<.12)return;
  c.save();
  c.globalAlpha=clamp(p.item)*hand;
  tangent(c,project,1158-252*hand,1187-169*hand,645,0,1);
  kernel(c,0,0,67);
  c.restore();
}

function heart(c,project,p){
  c.save();held(c,project,p,p.item);c.translate(-4,26);c.rotate(.13);
  const sateen=shade(c,-121,-151,374,'#ffd1d7','#fa728c','#ce2848','#770d35');
  c.beginPath();c.moveTo(0,221);
  c.bezierCurveTo(-76,206,-337,11,-296,-142);c.bezierCurveTo(-279,-237,-112,-309,0,-166);
  c.bezierCurveTo(94,-300,271,-252,296,-142);c.bezierCurveTo(321,12,82,203,0,221);c.closePath();
  finish(c,sateen,'#701128',15);c.setLineDash([16,18]);stitch(c,7,'#ffbb9b');c.setLineDash([]);
  c.beginPath();c.moveTo(-230,-144);c.quadraticCurveTo(-191,-215,-141,-180);stitch(c,21,'#ffe2db96');
  c.restore();
}

function headband(c,project,p) {
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,960,704,477,0,1);
  c.rotate(-.062);
  const linen=blend(c,-535,0,988,0,['#906a79','#f7dedc','#fff8ef','#fffdf0','#a98079']);
  c.beginPath();c.moveTo(-503,-64);c.quadraticCurveTo(-112,-137,362,-71);
  c.lineTo(402,51);c.quadraticCurveTo(23,-13,-564,55);c.closePath();finish(c,linen,'#8f574e',6);
  oval(c,-58,-35,51,51,'#c91939');
  for(let i=0;i<2;i++){
    c.beginPath();c.moveTo(-512,-39);
    const z=Math.sin(p.frame*25-i*.64)*57;
    c.bezierCurveTo(-668,-43,-720,-181,-928,-128+z+142*i);
    c.lineTo(-867,-190+z+146*i);c.lineTo(-909,-227+z+151*i);
    c.bezierCurveTo(-737,-279,-594,-136,-503,-79);c.closePath();finish(c,linen,'#a56968',7);
  }
  c.restore();
}
function wand(c,project,p,image){
  if(!project.cuff)return;
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,...project.cuff,-33,1);
  c.rotate(-.391+.685*p.write-.083*p.strokeL);
  c.translate(0,88);
  if(p.prop==='lightstick'){
    oval(c,0,-494,297,302,shade(c,0,-494,304,'#ffe6ffc2','#ff64df4b','#ec349c00'));
    box(c,-30,-482,60,311,29,blend(c,-31,0,62,0,['#ae4885','#fffffc','#ed5ef4','#9b23ab']),'#ffc2f9',9);
    c.save();c.translate(0,-514);c.rotate(.205);
    c.beginPath();c.moveTo(0,-170);
    for(let i=0;i<5;i++){
      c.lineTo(55,-79);c.rotate(Math.PI*.4);c.lineTo(0,-170);
    }
    c.closePath();
    finish(c,shade(c,-15,20,163,'#ffffed','#ffdc9d','#fb7197'),'#fff8da',23);
    c.restore();
  }else{
    c.beginPath();c.moveTo(-17,-102);c.lineTo(1,-772);c.lineTo(21,-101);c.closePath();
    finish(c,'#ffe8be','#ffda9c',8);
  }
  const gold=blend(c,-53,0,101,0,['#79503d','#ffc270','#ffe9a0','#a04c35']);
  const velvet=blend(c,-45,0,98,0,['#170e1a','#664052','#3e2130','#140c16']);
  box(c,-43,-212,86,255,32,velvet,gold,13);
  box(c,-48,-218,96,32,13,gold);box(c,-44,-171,89,12,5,gold);
  c.save();c.translate(2,-89);c.rotate(-.274+.104*p.write);
  oval(c,4,13,87,65,shade(c,-6,10,94,'#220510df','#2b040a94','#1c020800'));
  c.beginPath();c.moveTo(-69,-20);c.bezierCurveTo(-46,-65,65,-56,73,-20);
  c.bezierCurveTo(99,53,16,60,-58,34);c.quadraticCurveTo(-81,22,-69,-20);c.closePath();
  c.clip();c.drawImage(image,749,1126,128,124,-79,-57,165,118);
  c.fillStyle=blend(c,-51,-47,0,102,['#ffc9d6a1','#da284f40','#750b226e','#350418ed']);
  c.fillRect(-81,-53,169,119);
  c.restore();
  c.restore();
}
function chain(c,project,p){
  c.save();c.globalAlpha=clamp(p.item);tangent(c,project,867,1150,512,0,1);
  c.rotate(.04*Math.sin(p.frame*26)-p.roll*.45);
  for(let i=-8;i<=8;i++){
    const x=46*i,y=139-.00126*x*x;
    c.save();c.translate(x,y);c.rotate(-.00252*x);
    c.beginPath();c.ellipse(0,0,38,i%2?14:22,0,0,Math.PI*2);
    stitch(c,26,'#612f23');stitch(c,17,blend(c,0,-36,0,72,['#af641f','#fffbc0','#f8ab32','#893e19']));
    c.restore();
  }
  const gold=shade(c,-49,165,156,'#ffffc0','#ffcf54','#a34c20');
  c.beginPath();c.arc(0,224,96,-.13,4.81);c.bezierCurveTo(-59,169,-4,265,96,213);
  finish(c,gold,'#85471e',12);c.restore();
}
export const showtime={popcorn,bite:popcorn,heart,band:headband,lightstick:wand,conduct:wand,chain};
