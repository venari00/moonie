import {oval, shade, stitch, tangent} from './face.mjs';
import {clamp, smooth} from './surface.mjs';

export function finish(c, color, edge, width) {
  c.fillStyle=color;c.fill();
  if(edge)stitch(c,width,edge);
}
export function box(c,x,y,w,h,r,fill,edge,width) {
  c.beginPath();c.roundRect(x,y,w,h,r);finish(c,fill,edge,width);
}
export function blend(c,x,y,dx,dy,colors) {
  const gradient=c.createLinearGradient(x,y,x+dx,y+dy);
  colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
  return gradient;
}

function glasses(c,project,p) {
  c.save();
  c.globalAlpha=clamp(p.glasses*1.72);
  tangent(c,project,867,925-p.adjust*33+235*(1-p.glasses),537,0,1);
  c.rotate((1-p.glasses)*-.21+.042*p.adjust);
  const brass=blend(c,0,-159,0,304,['#fff3bf','#dea342','#713e21','#eabe75','#926244']);
  c.beginPath();c.moveTo(-92,-21);c.bezierCurveTo(-48,-61,48,-61,92,-21);
  stitch(c,41,'#32191a');stitch(c,26,brass);
  for (const side of [-1,1]) {
    c.save();c.scale(side,1);c.translate(238,0);
    c.beginPath();c.moveTo(151,-44);c.lineTo(193,-50);c.lineTo(234,-82);
    stitch(c,33,'#2b1517');stitch(c,16,brass);
    const dark=p.prop==='jazz'||p.prop==='shades';
    const glass=blend(c,-50,-146,98,265,dark?['#15131c','#313143','#0b0a0f','#472d3b']:['#c8edff5f','#88caff0b','#2627451e','#dfedff46']);
    oval(c,0,0,152,144,glass);stitch(c,38,'#361516');stitch(c,23,brass);stitch(c,5,'#fff2bc');
    const lift=-p.turn*114*side;
    c.beginPath();c.moveTo(-114,-47);c.quadraticCurveTo(-96,-102,-48+lift,-109);
    stitch(c,15,'#fffbe5bc');
    oval(c,162,-39,12,12,'#fff2c9');c.restore();
  }
  c.restore();
}

function hat(c,project,p) {
  c.save();tangent(c,project,986,486-148*(1-p.hat),319,29,.92);
  c.rotate(.097-p.earR*.17+(1-p.hat)*.43);
  c.globalAlpha=clamp(p.hat);
  oval(c,0,-2,238,71,shade(c,1,-5,218,'#34051994','#4d101e00'));
  const cotton=blend(c,-234,0,494,0,['#bba8ba','#fffafa','#fcf9f6','#fff','#d4c7d3','#968696']);
  c.beginPath();c.moveTo(-211,-44);
  c.bezierCurveTo(-238,-143,-359,-109,-331,-258);
  c.bezierCurveTo(-320,-348,-227,-374,-161,-344);
  c.bezierCurveTo(-139,-488,123,-503,160,-344);
  c.bezierCurveTo(262,-397,380,-297,322,-171);
  c.bezierCurveTo(304,-126,227,-125,213,-62);
  c.lineTo(198,-35);c.closePath();finish(c,cotton,'#7e586c',6);
  for (let i=-2;i<=2;i++) {
    c.beginPath();c.moveTo(i*76,-68);c.quadraticCurveTo(i*70,-152,i*111,-236-Math.cos(i*3)*13);
    stitch(c,15,blend(c,0,-80,0,-148,['#967987a8','#b4a5ab04']));
  }
  c.beginPath();c.moveTo(-209,-113);c.quadraticCurveTo(0,-78,214,-113);
  c.lineTo(204,-19);c.quadraticCurveTo(18,41,-198,-12);c.closePath();finish(c,cotton,'#b3a1ad',8);
  c.beginPath();c.moveTo(-187,-39);c.quadraticCurveTo(-13,3,177,-41);stitch(c,6,'#fffafa');
  c.restore();
}

export function held(c, project, p, amount) {
  tangent(c,project,867,1319+(1-amount)*232,562,0,1);
  c.rotate(-p.roll*.55-.05-.19*(1-amount));
  c.globalAlpha=clamp(amount);
  oval(c,0,19,339,195,shade(c,0,13,316,'#360011aa','#1d001000'));
}
function notebook(c,project,p) {
  c.save();held(c,project,p,p.notebook);
  const leather=blend(c,-266,-105,521,209,['#b28a4d','#694029','#977136','#dcac6a']);
  box(c,-267,-141,535,295,32,'#412438',leather,28);
  for (const side of [-1,1]) {
    c.save();c.scale(side,1);
    c.beginPath();c.moveTo(0,-135);c.quadraticCurveTo(92,-186,245,-141);c.lineTo(245,117);
    c.quadraticCurveTo(82,89,0,140);c.closePath();
    finish(c,blend(c,0,0,221,0,['#ae8c75','#fff6d8','#fff1cf','#f0d8b4']),'#be945f',7);
    for(let i=0;i<4;i++){
      const y=-76+i*46;
      c.beginPath();c.moveTo(37,y);c.quadraticCurveTo(94,y-26,212,y-9);stitch(c,5,'#cbab95');
      if(side>0 && i>1)continue;
      c.beginPath();c.moveTo(47,y-16);
      for(let j=1;j<9;j++) c.lineTo(47+17*j,y-25+11*Math.cos(3.4*j+i));
      stitch(c,8,'#564659');
    }
    c.restore();
  }
  c.restore();
}
export function pencil(c,project,p) {
  c.save();
  tangent(c,project,951+p.write*42,1324+(1-p.notebook)*206+p.write*13,684,0,1);
  c.globalAlpha=clamp(p.notebook);c.rotate(.84+p.write*.071-p.roll);
  const wood=blend(c,-28,0,56,0,['#b75323','#f7b646','#ffe485','#e99732','#a65620']);
  c.beginPath();c.moveTo(0,1);c.lineTo(-28,-69);c.lineTo(28,-69);c.closePath();finish(c,'#fae5ae','#4e2b27',6);
  box(c,-28,-301,56,242,8,wood,'#6b301d',5);
  box(c,-28,-351,56,54,12,'#ee7880','#913c3a',6);
  box(c,-31,-311,62,42,6,blend(c,-30,0,60,0,['#8c7160','#fff2c9','#917658']),'#725345',5);
  oval(c,0,-8,8,13,'#382329');c.restore();
}

function calculator(c,project,p) {
  c.save();held(c,project,p,p.calculator);
  const edge=blend(c,-150,-186,300,294,['#f8d18a','#7f5036','#d99656']);
  box(c,-188,-199,376,401,51,'#1a1420',edge,12);
  box(c,-172,-207,344,381,37,blend(c,-177,-167,280,257,['#664254','#382432','#251a28']),'#90646c',9);
  box(c,-139,-173,278,101,13,'#bae1d7','#180f1c',9);
  // Hand-set seven-segment digits avoid platform font differences.
  for (const [x,segments] of [[16,[1,2,3,5]],[75,[0,2,3,4,6]]]) {
    const points=[[0,0,35,0],[0,0,0,28],[35,0,35,28],[0,28,35,28],[0,28,0,56],[35,28,35,56],[0,56,35,56]];
    for (const i of segments) {
      const [x1,y1,x2,y2]=points[i];
      c.beginPath();c.moveTo(x+x1,y1-151);c.lineTo(x+x2,y2-151);stitch(c,11,'#253835');
    }
  }
  for(let row=0;row<3;row++)for(let col=0;col<4;col++){
    const x=-138+col*72,y=-12+row*57;
    const down=col===3&&row===1?clamp(p.write):0;
    box(c,x,y+down*8,57,39,10,col===3?'#f5ae54':'#e3cfd6','#2b1926',5);
    if(col===3){c.fillStyle='#57252a';c.fillRect(x+11,y+down*8+17,34,6);}
  }
  c.restore();
}

// Delay each scarf section relative to the section held by the wing. The knit pattern moves with the fabric.
function scarf(c,project,p) {
  c.save();
  tangent(c,project,747,1181,590,0,1);
  c.globalAlpha=clamp(p.scarf);
  function knot(t,bottom) {
    const x=239-1193*t;
    const lag=Math.sin(Math.PI*t)*p.wave;
    const y=-113*t-238*t*t-p.wave*t*203+124*lag+53*Math.sin(8*t+lag*3.7)+(1-p.scarf)*221;
    const arc=1-smooth(0,.21,t);
    return [x+bottom*(41*t+24*arc),y+bottom*(155+25*lag)-arc*54];
  }
  const [sx,sy]=knot(0,1);
  c.save();c.translate(sx-24,sy-115);c.rotate(-.27+.16*p.wave);
  const wool=blend(c,-148,0,166,0,['#680e26','#a91838','#cd2741','#8b112a']);
  box(c,-151,0,168,277,12,wool);
  c.fillStyle='#efb569';c.fillRect(-151,129,168,42);
  c.fillRect(-151,202,168,18);
  for(let j=0;j<8;j++){
    c.beginPath();c.moveTo(-140+j*20,267);c.lineTo(-147+j*20,317-p.wave*j);
    stitch(c,13,j%2?'#edb568':'#a41630');
  }
  c.restore();
  for(let i=0;i<32;i++){
    const a=i/32,b=(i+1)/32;
    const t=knot(a,0),e=knot(b,0),f=knot(b,1),g=knot(a,1);
    const stripe=(i>>2)%2;
    const wool=blend(c,t[0],t[1],0,145,stripe?['#fffce8','#f8d49e','#d1985d']:['#dd4a62','#a71633','#700e28']);
    c.beginPath();c.moveTo(...t);c.lineTo(...e);c.lineTo(...f);c.lineTo(...g);c.closePath();finish(c,wool,wool,3);
    c.beginPath();c.moveTo(...t);c.lineTo(...e);stitch(c,9,'#ffe5aa');
    c.beginPath();c.moveTo(...g);c.lineTo(...f);stitch(c,9,'#9f5836');
  }
  for(let i=0;i<8;i++){
    const [x,y]=knot(1,i/7);c.beginPath();c.moveTo(x,y);
    c.quadraticCurveTo(x-54,y+31,x-96,y+52-p.wave*65);stitch(c,11,i%2?'#fff5c9':'#fab95e');
  }
  c.restore();
}
export function accessories(c,project,p) {
  if(p.glasses>.001)glasses(c,project,p);
  if(p.hat>.001)hat(c,project,p);
  if(p.notebook>.001)notebook(c,project,p);
  if(p.calculator>.001)calculator(c,project,p);
  if(p.scarf>.001)scarf(c,project,p);
}
