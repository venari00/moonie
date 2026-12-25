import {clamp, mix, smooth} from './surface.mjs';

const pulse=(t,center,radius)=>smooth(radius,0,Math.abs(t-center));
const span=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);

// Count confirmed playback changes on the same track, not scrubs, repeated paused samples or control presses.
// This clock does not send playback commands.
export function intermission(){
  let mode='',at=0,position=0,until=0,turns=[],closed=false;
  function clear(){
    mode='';turns=[];position=at=until=0;
  }
  function advance(t){
    if(!mode||t<until)return '';
    const left=mode;
    mode='';
    return left;
  }
  function pause(t,playhead,eyes){
    if(mode==='sulk')return;
    closed=eyes>.6;
    mode='peek';at=t;position=playhead;until=t+3.24;
  }
  function resume(t,sass){
    if(mode==='sulk')return true;
    if(mode!=='peek'||t-at>3.24)return false;
    // Three quick pairs within eight seconds trigger the reaction. Further taps cannot extend it; counting
    // resumes only after it ends.
    turns=turns.filter(e=>t-e<=8);
    turns.push(t);
    const refuse=turns.length>=3&&sass>.14;
    if(refuse)turns=[];
    mode=refuse?'sulk':'rejoin';at=t;until=t+(refuse?10:.88);
    return true;
  }
  function peek(p,t,up){
    if(closed)p.blink=Math.max(p.blink,smooth(.88,.63,t));
    const hold=span(t,.27,.49,.63,.88),wink=span(t,.52,.76,1.17,1.47);
    const head=span(t,.54,1.07,1.47,2.44);
    const eyes=span(t,.48,.75,1.68,2.12);
    const ask=span(t,1.73,2.35,2.76,3.24);
    if(t<.27)return;
    const own=span(t,.4,.8,2.81,3.24);
    p.blink=Math.max(p.blink,hold);
    p.wink=Math.max(p.wink,wink);
    p.lookX=mix(p.lookX,-eyes,own);
    p.lookY=mix(p.lookY,(up?-.63:-.22)*eyes-.1*ask,own);
    p.turn=mix(p.turn,-.234*head,own);
    p.nod+=.079*pulse(t,.68,.23)-.063*head-.076*ask;
    p.roll-=.126*head-.113*ask;
    p.earL-=.314*pulse(t,.91,.4)+.125*ask;
    p.earR+=.31*head+.077*pulse(t,2.23,.36);
    p.bow+=.11*pulse(t,1.1,.49);
    p.alert+=.8*eyes+.36*ask;
    p.worry+=.18*eyes+.39*ask;
    p.mouth+=.205*ask;
    p.round+=.74*ask;
    p.left+=.21*span(t,.49,.73,1.14,1.98);
    p.right+=.082*span(t,.57,.83,.96,1.38);
  }
  function sulk(p,t){
    const tuck=smooth(.12,.56,t),turn=span(t,.36,1.02,8.51,9.94);
    const huff=pulse(t,.82,.41),sideEye=span(t,3.2,3.7,4.64,5.26);
    const thaw=smooth(9.42,10,t);
    p.fold=tuck;
    p.coverL+=.517*tuck;p.coverR+=.461*smooth(.25,.64,t);
    p.squash+=.107*pulse(t,.19,.19)+.053*tuck-.061*huff;
    p.nod+=.16*pulse(t,.25,.22)-.143*turn-.083*huff+.138*sideEye;
    p.roll+=.098*turn-.124*sideEye;
    p.turn+=.246*turn-.103*sideEye;
    p.earL+=.41*tuck-.32*sideEye-.21*thaw;
    p.earR+=.146*tuck+.28*huff-.26*thaw;
    p.bow-=.146*tuck-.14*sideEye;
    p.blink=span(t,.08,.25,1.3,1.76)+pulse(t,6.51,.194);
    p.lookX=.58*turn-1.56*sideEye-.51*thaw;
    p.lookY=-.65*turn+.51*sideEye;
    p.alert-=.68*turn-.82*sideEye;
    p.worry-=.46*tuck;
    p.mouth+=.31*huff;p.round+=huff;
    p.joy+=.28*thaw;
  }
  function apply(p,t,up){
    const age=t-at;
    if(mode==='peek')peek(p,age,up);
    if(mode==='sulk')sulk(p,age);
    if(mode==='rejoin'){
      const happy=pulse(age,.36,.37),hop=pulse(age,.37,.23);
      p.joy+=.64*happy;p.blink=Math.max(p.blink,.98*happy);
      p.lift+=139*hop;p.squash+=.08*pulse(age,.113,.115)-.047*hop+.066*pulse(age,.65,.15);
      p.left+=.32*hop;p.right+=.42*hop;
      p.earL+=.22*pulse(age,.58,.23);p.earR+=.15*happy;
    }
  }
  function wait(t){
    if(mode!=='sulk')return 1/60;
    // No new frames are needed while the pose is held.
    const s=t-at;
    if(s>2.21&&s<3.18||s>5.72&&s<6.28||s>7.07&&s<8.48){
      return Math.min(.135,Math.max(.018,until-t));
    }
    return 1/45;
  }
  return {clear,advance,pause,resume,apply,wait,
    get mode(){return mode;},
    moving:t=>mode==='peek'&&t-at<.72,
    time:t=>position+Math.max(0,t-at),
    gain:t=>mode==='peek'?smooth(.68,.35,t-at):mode==='rejoin'?mix(.54,1,clamp((t-at)/.7)):1
  };
}
