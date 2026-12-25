import {oval,shade,stitch,tangent} from './face.mjs';
import {blend,box,finish,held} from './accessories.mjs';
import {clamp,smooth} from './surface.mjs';

function paper(c,width,height) {
  const bone=blend(c,-width/2,-height/2,width,height,['#fffef7','#fff7d9','#f0cead']);
  box(c,-width/2,-height/2,width,height,18,bone,'#985e53',8);
  for(let i=-1;i<=2;i++){
    c.beginPath();c.moveTo(32-width/2,i*height*.154);c.lineTo(width*(i===2?.12:.35),i*height*.154);
    stitch(c,10,'#9d8388');
  }
}
function boards(c,project,p) {
  c.save();
  held(c,project,p,p.item);
  const gold=blend(c,-218,22,493,-81,['#864d27','#ffe3a3','#f6bf6a','#955329']);
  if(p.prop==='copy'){
    c.rotate(.18);
    box(c,-186,-221,372,443,37,'#7a453d',gold,14);
    paper(c,316,391);
    box(c,-86,-238,172,83,19,gold,'#724338',9);
    oval(c,0,-226,19,19,'#653936');oval(c,0,-226,10,10,'#ffd792');
  }else if(p.prop==='code'){
    c.rotate(-.041);
    const ink=blend(c,-260,-153,461,401,['#51405a','#1b1827','#362335']);
    box(c,-271,-174,542,346,43,ink,gold,12);
    for(let i=0;i<3;i++)oval(c,-220+43*i,-126,11,11,['#ff7d7f','#ffc366','#97e5bb'][i]);
    c.beginPath();c.moveTo(-155,-36);c.lineTo(-89,16);c.lineTo(-155,68);
    stitch(c,35,'#b7f6de');
    const pulse=.4+.6*Math.cos(p.frame*40)**2;
    c.globalAlpha*=pulse;
    box(c,-44,52,103,29,10,'#ffdda1');
  }else{
    c.rotate(.026);c.translate(0,21);
    const frame=blend(c,-321,-142,550,301,['#fff1d6','#e6afa5','#ce8c95','#955569']);
    box(c,-316,-112,632,256,44,'#673747','#4c2031',12);
    box(c,-316,-134,632,238,40,frame,'#ffecbc',8);
    for(let i=0;i<3;i++)for(let j=0;j<8;j++){
      if(i===2&&j>1&&j<6)continue;
      const wide=j===1&&i===2;
      const down=(Math.floor(p.frame*39)+i*3)%8===j;
      const x=-285+j*72,y=-111+i*69+(down?11:0),w=wide?339:53;
      box(c,x,y+10,w,45,10,'#864853');
      box(c,x,y,w,45,10,down?'#ffbaba':i===0&&j===0?'#c3274d':'#fff2da');
    }
  }
  c.restore();
}
function packageBox(c,project,p) {
  c.save();
  held(c,project,p,p.item);
  c.rotate(.058);
  const shadow=blend(c,0,-138,40,273,['#ffc984','#d08547','#9e5233']);
  box(c,-289,-146,539,310,16,shadow,'#6c3829',9);
  c.beginPath();c.moveTo(248,164);c.lineTo(314,103);c.lineTo(314,-198);
  c.lineTo(248,-146);c.closePath();finish(c,'#8b472b','#733a28',8);
  c.beginPath();c.moveTo(-289,-146);c.lineTo(-222,-198);c.lineTo(314,-198);
  c.lineTo(248,-146);c.closePath();finish(c,'#ffdb96','#80412f',8);
  c.beginPath();c.moveTo(-80,158);c.lineTo(-80,-146);c.lineTo(-14,-198);
  c.lineTo(71,-198);c.lineTo(5,-146);c.lineTo(5,158);c.closePath();
  finish(c,blend(c,0,-196,0,340,['#ffeebb','#dcac6e','#e7af70']),'#bc7b45',4);
  c.save();c.translate(138,27);c.rotate(-.07);
  box(c,-76,-58,150,112,7,'#fff2d5');
  for(let i=-6;i<=6;i++)box(c,i*9-2,-38,i%3?4:8,43,2,'#663333');
  box(c,-55,22,83,9,4,'#683932');
  c.restore();c.restore();
}
function blizzard(c,project,p) {
  const t=p.frame;
  for(let i=0;i<12;i++) {
    const u=clamp((t-i*.035)*3.26);
    if(!u)continue;
    c.save();c.globalAlpha=clamp(p.item*1.7)*smooth(0,.15,u);
    const x=867+442*Math.sin(i*4.364)+144*Math.sin(9*u+i);
    const y=154+u*(1201+Math.sin(i*2.22)*181);
    tangent(c,project,x,y,621,0,.75+.16*Math.sin(i*2.38));
    c.rotate(.36*Math.sin(i*44)+2*(1-u));paper(c,262,308);
    c.restore();
  }
}
function cord(c,project,p) {
  c.save();held(c,project,p,p.item);
  for(const side of [-1,1]){
    c.save();c.scale(side,1);c.rotate(-.135+.085*Math.sin(14*p.frame+side*.46));
    c.beginPath();c.moveTo(396,36);c.bezierCurveTo(371,192,232,192,193,41);c.lineTo(176,7);
    stitch(c,61,'#311826');stitch(c,46,'#363344');stitch(c,11,'#6e5768');
    c.translate(157,-80);c.rotate(-.42);
    box(c,-94,-78,166,149,37,blend(c,-14,-81,0,159,['#f5daca','#bc9a9c','#847080']),'#442734',10);
    if(side>0)for(let i=0;i<2;i++)box(c,-161,-43+i*59,72,28,8,'#ffe29d','#724339',6);
    else for(let i=0;i<2;i++)oval(c,-67,-32+i*59,12,17,'#32212a');
    c.restore();
  }
  c.restore();
}
function pencil(c,project,p) {
  const slip=clamp((p.frame-.68)/.31);
  const u=slip*slip;
  c.save();c.globalAlpha=clamp(p.item);
  tangent(c,project,912-755*slip,372+883*u,213,0,1);
  c.rotate(.086-.24*Math.sin(p.frame*12.56)-slip*2.76);
  const paint=blend(c,0,-49,0,90,['#8e3a20','#ffb535','#ffda61','#f2a028','#733014']);
  c.beginPath();c.moveTo(-413,0);c.lineTo(-263,-43);c.lineTo(-263,43);c.closePath();
  finish(c,'#ffddae','#82351e',8);
  box(c,-277,-44,571,88,6,paint,'#72311e',7);
  box(c,275,-44,115,88,21,blend(c,0,-49,0,90,['#fd9c98','#fa7983','#a42b51']),'#862136',9);
  box(c,254,-48,61,96,7,blend(c,0,-49,0,94,['#b49a74','#fff5d0','#a58b71']),'#895233',7);
  oval(c,-393,0,22,12,'#261e27');c.restore();
}
function tissue(c,project,p){
  const wipe=(p.prop==='polish');
  c.save();c.globalAlpha=clamp(p.item);
  const grip=wipe?smooth(.06,.48,p.coverR):1;
  const x=wipe?1322-grip*319+36*p.write:572,y=wipe?1262-grip*202+19*p.write:1040+33*Math.cos(p.frame*34);
  tangent(c,project,x,y+(1-p.item)*(wipe?88:308),595,0,wipe?.71:1);
  c.rotate(.06+p.write*.18+(wipe?-.31:.48));
  const silk=blend(c,-136,-125,222,201,['#fcfdff','#c9ceec','#fffefb','#ccb4cb']);
  c.beginPath();c.moveTo(-118,-74);c.quadraticCurveTo(-106,-161,-36,-139);
  c.lineTo(85,-120);c.lineTo(137,136);c.quadraticCurveTo(-24,62,-114,129);
  c.closePath();finish(c,silk,'#996580',7);
  c.beginPath();c.moveTo(-92,76);c.quadraticCurveTo(-48,45,-70,-100);
  stitch(c,10,'#fff9f2');c.restore();
}
export const stationery={
  typing:boards,code:boards,copy:boards,parcel:packageBox,delivered:packageBox,
  tabs:blizzard,unplugged:cord,balance:pencil,polish:tissue,tissue
};
