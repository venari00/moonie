import {oval,shade,stitch,tangent} from './face.mjs';
import {blend,box,finish,held} from './accessories.mjs';
import {clamp,smooth} from './surface.mjs';

function helmet(c,project,p){
  const a=clamp(p.item);
  c.save();tangent(c,project,953,479,492,12,1);
  c.globalAlpha=a;
  c.save();c.scale(1,.38);
  oval(c,0,36,307,307,shade(c,0,36,307,'#3d0716da','#49071885','#50091700'));
  c.restore();
  c.translate(0,-286*(1-a)+p.squash*106);
  c.rotate(.048+.37*(1-a)-.047*p.reachR);
  const brass=blend(c,-263,0,516,41,['#aa4f10','#ffb51f','#fff087','#ffd242','#f28c0f','#9f4d0e']);
  c.beginPath();c.moveTo(-270,-57);
  c.bezierCurveTo(-285,-396,248,-440,265,-78);
  c.quadraticCurveTo(0,1,-270,-57);c.closePath();
  finish(c,brass,'#723019',10);
  for(const s of [-1,1]){
    c.beginPath();c.moveTo(s*164,-107);c.quadraticCurveTo(s*169,-217,s*88,-282);
    stitch(c,23,'#ae570f80');stitch(c,11,'#ffdc57');
  }
  c.beginPath();c.moveTo(-37,-108);c.quadraticCurveTo(-57,-316,-33,-330);
  c.lineTo(36,-332);c.quadraticCurveTo(51,-306,35,-117);
  finish(c,blend(c,-38,0,77,0,['#ca6907','#fff6a8','#ffca35','#c9720b']),'#af60168f',6);
  c.beginPath();c.moveTo(-266,-90);c.quadraticCurveTo(0,-115,265,-89);
  c.lineTo(269,-49);c.quadraticCurveTo(0,13,-266,-51);c.closePath();
  finish(c,'#472a33','#ac5218',8);
  for(const s of [-1,1]){
    c.beginPath();c.moveTo(s*147,-86);c.lineTo(s*211,-82);
    c.lineTo(s*219,-47);c.lineTo(s*156,-49);finish(c,'#ffd751');
  }
  c.beginPath();c.moveTo(-273,-64);c.quadraticCurveTo(-430,-38,-295,9);
  c.quadraticCurveTo(-78,82,289,-9);c.quadraticCurveTo(363,-56,268,-69);
  c.quadraticCurveTo(0,-22,-273,-64);c.closePath();
  finish(c,brass,'#8b441e',9);
  c.beginPath();c.moveTo(-292,-37);c.quadraticCurveTo(-74,14,245,-41);stitch(c,9,'#fff1aa');
  oval(c,-11,-126,77,79,'#68322c');stitch(c,9,'#ffe799');
  c.beginPath();c.arc(-11,-129,52,.22,Math.PI*1.52);
  c.bezierCurveTo(-52,-135,-7,-101,40,-119);finish(c,'#ffe8a4');
  c.restore();
}

function map(c,project,p){
  c.save();held(c,project,p,p.item);
  const a=clamp(p.item);c.translate(0,3+14*p.write);c.rotate(.168*p.write);
  c.scale(.25+.85*smooth(.08,.28,p.frame)*smooth(.949,.78,p.frame),.87+.28*a);
  for(let i=0;i<4;i++){
    c.save();c.translate(i*183-366,0);
    const sign=i%2?1:-1;
    c.transform(1,.243*sign,0,1,0,-sign*22);
    const page=blend(c,0,0,183,0,sign>0?['#d1a674','#ffedbd']:['#fff5ca','#d7b083']);
    box(c,-2,-156,187,317,5,page,'#914f39',7);
    c.beginPath();c.rect(0,-140,183,277);c.clip();c.translate(-i*183,0);
    for(let j=0;j<8;j++){
      oval(c,14+(j*197%716),-116+(j*151%233),47+(j*21%59),25+(j*13%41),j%2?'#76aa72':'#99be7b');
    }
    c.beginPath();
    for(let j=0;j<10;j++){
      c.moveTo(j*79-44,-160);c.lineTo(j*79+55,160);
      c.moveTo(0,j*57-190);c.lineTo(754,j*57-102);
    }
    stitch(c,6,'#fff4d2b0');
    c.beginPath();c.moveTo(-22,101);c.bezierCurveTo(201,-126,214,218,429,84);
    c.bezierCurveTo(541,-32,552,-143,762,-83);stitch(c,53,'#5fa6bb');stitch(c,35,'#97d5da');
    c.beginPath();c.moveTo(64,-56);c.bezierCurveTo(193,61,187,-120,328,-75);
    c.bezierCurveTo(465,-30,458,165,629,43);
    c.setLineDash([17,27]);stitch(c,13,'#a03237');c.setLineDash([]);
    oval(c,64,-56,23,22,'#862539');stitch(c,8,'#fff7ca');
    c.beginPath();c.moveTo(597,2);c.lineTo(666,82);c.moveTo(665,6);c.lineTo(598,79);
    stitch(c,27,'#fcf0c3');stitch(c,18,'#b42537');
    c.fillStyle=sign>0?'#5d1c1a13':'#fff4cc26';c.fillRect(0,-144,744,295);
    c.restore();
  }
  c.restore();
}
function star(c,x,y,r,angle){
  c.save();c.translate(x,y);c.rotate(angle);
  c.beginPath();c.moveTo(0,-r);
  for(let i=0;i<4;i++){c.quadraticCurveTo(r*.14,-r*.14,r,0);c.rotate(Math.PI/2);}
  finish(c,'#ffe6ad');c.restore();
}
function blanket(c,project,p){
  const a=clamp(p.item),pull=p.adjust;
  c.save();tangent(c,project,864,1420-pull*238+235*(1-a),552,0,1);
  c.rotate(-p.roll*.63);c.globalAlpha=a;
  const fabric=blend(c,-481,0,952,0,['#443254','#90567f','#bf7e9f','#8a4d77','#60395f','#925684','#563559']);
  const edge=blend(c,-484,0,994,10,['#975e73','#ffddbf','#ea9e99','#dc978c','#ffdbb6','#9c5775']);
  const length=113+191*pull;
  c.beginPath();c.moveTo(-480,-151);
  c.bezierCurveTo(-544,42,-383,length+61,-54,length+53);
  c.bezierCurveTo(238,length+42,532,length-46,477,-203);
  c.quadraticCurveTo(96,-132,-480,-151);c.closePath();
  finish(c,fabric,'#4f254b',11);
  c.save();c.clip();
  for(let d=0;d<2;d++){
    c.beginPath();
    for(let x=-870;x<883;x+=9){
      c.moveTo(x,-212);c.lineTo(x+(d?1:-1)*497,479);
    }
    stitch(c,3,d?'#ffbfc620':'#30153327');
  }
  c.beginPath();c.moveTo(-468,-138);
  c.bezierCurveTo(-517,24,-378,length+34,-54,length+27);
  c.bezierCurveTo(215,length+18,509,length-59,455,-188);
  stitch(c,19,'#5723416e');c.setLineDash([14,15]);stitch(c,7,'#f5c897bc');c.setLineDash([]);
  for(let row=0;row<5;row++)for(let col=0;col<6;col++){
    const x=-433+col*177+(row%2)*81,y=-56+row*112;
    star(c,x,y,19+9*Math.sin(row+col*4),x/483-.12);
    oval(c,x+73,y-29,8,8,'#efb8bd');
  }
  for(const x of [-383,-224,64,283]){
    c.beginPath();c.moveTo(x,-120);c.quadraticCurveTo(x-46,14,x+42,length+43);
    for(let w=84;w>=12;w-=18)stitch(c,w,blend(c,x,-84,52,293,['#39102628','#40153504']));
  }
  c.restore();
  c.beginPath();c.moveTo(-464,-167);c.bezierCurveTo(-223,-113,-86,-94,105,-141);
  c.quadraticCurveTo(301,-193,463,-187);
  stitch(c,105,'#603552');stitch(c,91,edge);stitch(c,49,'#ffe7d788');
  c.setLineDash([13,26]);stitch(c,11,'#864857');c.setLineDash([]);
  c.restore();
}
export const belongings={helmet,map,blanket};
