import {clamp,mix,smooth} from './surface.mjs';
import {box,blend,finish} from './accessories.mjs';
import {oval,stitch} from './face.mjs';

// Hold the live scene until Windows reports activity. Timed previews use the same entrance and exit.
export const nestTime=Object.freeze({rest:8.4,alarm:10.2,end:14.87});
const pulse=(t,c,r)=>smooth(r,0,Math.abs(t-c));
const span=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);
const slots=[
  [159,1306,-.67,-1],[1202,1304,.66,1],[361,1506,-.375,-1],[1011,1516,.385,1],[686,1576,.02,-1]
];
const start=i=>.78+i*.941;
const collect=(t,i)=>smooth(0,1.21,t-start(i));
const launched=(age,i)=>smooth(0,.62,age-.47-(4-i)*.32);

export function turnDown(p,frame,bedding){
  const t=frame*nestTime.end,age=t-nestTime.alarm;
  const laid=bedding?.laid??t;
  const step=Math.min(laid,t);
  const returning=age>=0;
  const startle=pulse(age,.17,.21);
  const rest=smooth(5.94,7.33,step)*smooth(.41,.08,age);
  const hold=smooth(.15,.89,step)*smooth(2.63,1.79,age);
  const arrange=pulse(step,6.24,.5)*smooth(.27,0,age);
  const glance=span(t,.06,.25,.42,.77);
  p.bedding=bedding;
  p.item=span(t,.47,.85,12.69,12.97);
  p.shift-=178*hold;
  p.roll+=.14*glance-.156*rest+.136*arrange;
  p.lookX+=glance-.8*pulse(t,.726,.294);p.earR-=.17*glance;
  p.squash+=.144*rest+.089*arrange-.106*startle;
  p.earL+=.65*rest-.32*startle;p.earR+=.49*rest-.28*startle;
  p.nod+=.157*rest+.095*arrange-.164*startle;
  p.blink=Math.max(p.blink,rest,pulse(step,6.17,.23)*smooth(.27,0,age));
  p.joy+=.73*rest+.66*arrange;
  p.bow+=.123*rest;
  p.coverL+=.386*rest;p.coverR+=.418*rest;
  p.lift+=127*pulse(step,5.89,.33)*smooth(.24,0,age);
  for(let i=0;i<slots.length;i++){
    const sign=slots[i][3];
    const local=step-start(i);
    const arm=sign<0?'left':'right',cuff=sign<0?'coverL':'coverR';
    if(!returning){
      const grab=pulse(local,.36,.51),set=pulse(local,1.13,.356);
      p[arm]+=(sign<0?.64:.45)*grab;p[cuff]+=.414*set;
      p.lookX+=sign*(.96*grab+.44*set);p.turn+=sign*.181*grab;
      p.lookY-=.64*grab-.97*set;p.nod+=.172*set-.092*grab;
      p.roll+=sign*(.189*grab-.097*set);p.alert+=.53*grab;
      p.squash+=.071*set;p.lift+=64*grab;p.bow-=.093*set;
    }else{
      const from=age-.47-(4-i)*.32,live=collect(laid,i);
      const take=live*pulse(from,-.024,.19),fling=live*pulse(from,.258,.235);
      p[cuff]+=.44*take;p[arm]+=(sign<0?.69:.45)*fling;
      p.turn+=sign*.18*fling;p.roll-=sign*.181*fling;
      p.lookX+=sign*.84*fling;p.lookY+=.87*take-.68*fling;
      p.nod+=.14*take-.1*fling;p.lift+=66*fling;
    }
  }
  // Raise the ears before the jump; wait for the last pane to disappear before resetting the bow.
  const panic=span(age,.024,.18,1.88,2.43);
  p.alert+=1.1*panic;p.worry+=.78*panic;p.mouth+=.49*panic;p.round+=panic;
  p.lift+=248*pulse(age,.324,.25);
  p.earL+=.32*pulse(age,.517,.164);p.earR+=.38*pulse(age,.57,.174);
  p.squash+=.136*pulse(age,.561,.165);
  const fix=span(age,2.21,2.55,2.95,3.27);
  p.coverL+=1.02*fix;p.reach+=1.03*fix;
  p.bow+=.212*span(age,.13,.37,2.67,2.87)-.083*pulse(age,3.0,.12);
  p.roll-=.135*fix;p.wink+=fix;p.lookY-=.67*fix;
  const innocent=span(age,3.1,3.46,4.04,4.64);
  p.blink+=pulse(age,3.35,.119)+pulse(age,3.71,.138);
  p.lookY-=.6*innocent;p.lookX+=.35*innocent;p.alert+=.89*innocent;
  p.joy+=.54*innocent;p.roll+=.126*innocent;p.please=.37*innocent;
  if(innocent)p.glint=(age-3.73)*4;
}

const palette=[
 ['#fbac99','#b35375','#572648'],['#a7d9ce','#528c92','#212542'],
 ['#e1bdfe','#8564ab','#49335c'],['#a7bee9','#6974a5','#332f5e'],
 ['#ffdea1','#cc8454','#743353']
];
// Draw local motifs, not window contents.
function pane(c,id,width,height){
  const [rim,edge,night]=palette[id];
  const x=-width*.5,y=-height*.5;
  const stroke=blend(c,-100,y,112,height,['#fff9d9',rim,edge]);
  box(c,x-4,y+23,width+8,height,48,'#190e22a8','#28142791',8);
  box(c,x+4,y+30,width,height,43,'#170d20a1');
  box(c,x,y+10,width,height,44,edge,'#421f3e',14);
  box(c,x,y,width,height,43,blend(c,x,y,width*.18,height,[rim,edge,night]),stroke,10);
  for(let j=0;j<3;j++)oval(c,x+44+36*j,y+37,10,10,j?'#fffae5bd':'#fffbed');
  box(c,-13,y+28,width*.39,17,9,'#2e203e4f');
  c.save();
  c.beginPath();c.roundRect(x+18,y+67,width-36,height-89,[9,9,27,27]);c.clip();
  c.fillStyle=blend(c,0,y+67,0,height-89,[night,'#291c39']);c.fillRect(x,y,width,height);
  if(id===0||id===4){
    oval(c,width*.135,21,55,55,'#fff2b8');
    if(id===4)oval(c,width*.135+22,2,50,50,night);
    c.beginPath();c.moveTo(x,height*.36);c.quadraticCurveTo(x+101,-20,0,height*.22);
    c.quadraticCurveTo(139,height*.4,-x,-19);c.lineTo(-x,-y);c.lineTo(x,-y);c.closePath();
    finish(c,edge);
    c.beginPath();c.moveTo(x,-y*.13);c.bezierCurveTo(-65,-y*.37,-34,-y*.91,-x,-y*.67);
    c.lineTo(-x,-y);c.lineTo(x,-y);finish(c,night);
    for(const [a,b] of [[-.31,0],[-.15,-.1],[.34,.07],[-.08,.16]])
      oval(c,a*width,b*height,6,6,'#fff0bf');
  }else if(id===1){
    box(c,x+44,y+88,width*.23,height-135,16,edge);
    for(let i=0;i<3;i++)box(c,x+width*.39,y+98+i*44,width*[.4,.47,.313][i],18,9,i?'#fae8d8a4':rim);
  }else if(id===2){
    c.beginPath();
    for(let j=0;j<8;j++){
      const dx=x+width*(.16+j*.097);
      const span=(height-114)*[.19,.32,.18,.42,.35,.225,.09,.22][j];
      c.moveTo(dx,24-span);c.lineTo(dx,24+span);
    }
    stitch(c,22,rim);
  }else{
    for(let i=0;i<4;i++)for(let j=0;j<2;j++)
      box(c,x+width*(.11+i*.205),y+89+j*((height-130)/2+6),width*.173,(height-139)/2,13,(i+j)%3?edge:rim);
  }
  c.restore();
}

// Tie the ribbon's length to the last pane on entry and the first on exit.
function binding(c,amount,front){
  if(amount<.005)return;
  c.save();
  c.globalAlpha*=amount;
  c.translate(686,1723);c.scale(.31+.69*amount,amount);
  if(!front){
    c.beginPath();c.moveTo(-727,-389);
    c.bezierCurveTo(-673,28,-364,120,0,137);
    c.bezierCurveTo(374,136,685,12,727,-376);
    c.quadraticCurveTo(76,-14,-727,-389);
    finish(c,blend(c,0,-159,0,320,['#3a1e3a','#764354','#36162f']),'#3f2439',17);
  }
  const tape=blend(c,-627,0,1235,0,['#854358','#d87083','#f2a290','#9c4157','#51263d']);
  for(let i=0;i<2;i++){
    c.beginPath();c.moveTo(-666,-250-21*i);
    c.bezierCurveTo(-562,21+45*i,-196,-35+127*i,-2,12+59*i);
    c.bezierCurveTo(196,59+20*i,501,12+42*i,663,-249-33*i);
    stitch(c,75,'#451c35');stitch(c,62,tape);
    c.setLineDash([17,18]);stitch(c,6,'#ffdec782');c.setLineDash([]);
    c.translate(0,-9);stitch(c,6,'#fedbce42');c.translate(0,9);
    if(front)break;
  }
  c.restore();
}

export function windows(c,project,p){
  const t=p.frame*nestTime.end,age=t-nestTime.alarm;
  const laid=p.bedding?.laid??t,pattern=p.bedding?.pattern||'lwctrsrwcs';
  const tuck=smooth(5.33,6.21,Math.min(t,laid))*smooth(.925,.41,age)*clamp(p.item);
  binding(c,tuck,false);
  for(let i=0;i<slots.length;i++){
    const [x,y,turn,defaultSide]=slots[i];
    const pull=collect(Math.min(t,laid),i),send=launched(age,i);
    const present=pull*(1-send);
    if(present<.001)continue;
    const dir=pattern[i*2],aspect=pattern[i*2+1];
    const w=aspect==='t'?366:aspect==='s'?423:528,h=aspect==='t'?479:aspect==='s'?392:326;
    const source=dir==='l'?-437:dir==='c'?683:dir==='r'?1368:defaultSide<0?-311:1351;
    const fromY=dir==='c'?-129:156+(i%2)*178;
    const arc=Math.sin(Math.PI*present);
    // Reverse the same path if interrupted so a partly built window stays continuous.
    const bounce=age>0?0:pulse(t-start(i),1.23,.132);
    const px=mix(source,x,present)-arc*(source>700?148:221);
    const py=mix(fromY,y,present)-arc*87+bounce*26+present*(i<2?(h-326)*.29:0);
    const scale=(.165+.835*present)*(1-.066*bounce);
    c.save();c.translate(px,py);c.rotate(turn+arc*defaultSide*.54+.049*bounce);
    c.scale(scale,scale*(1-.091*arc));
    c.globalAlpha=clamp(p.item)*smooth(.022,.36,present);
    pane(c,i,w,h);c.restore();
  }
  binding(c,tuck,true);
}
