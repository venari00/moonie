import {smooth} from './surface.mjs';

// Derive reactions from existing dock events and short-lived counters. Do not add listeners or timers.
export function manners(){
  let muted=false,volume,widget=false,lyrics=false;
  let moves=0,moved=-10,handled=-60,grabbed=-60;
  let swings=0,slid=-10,ears=-60,tug=-60,wrapped=-60;
  let taps=0,tapAt=-10,hardHat=Infinity,dressed=-60;
  let nearPaws=false;
  function press(t){
    if(t-tapAt>.43)taps=0;
    tapAt=t;
    if(++taps>=8&&t-dressed>45){
      hardHat=t+1.91;taps=0;
    }
  }
  function after(t,spinning){
    if(hardHat===Infinity||t<hardHat||spinning)return;
    const late=t-hardHat>1.6;
    hardHat=Infinity;
    if(late)return;
    dressed=t;
    return 'helmet';
  }
  function landed(t,shaken,distance){
    if(distance<70||t-handled<4)return;
    moves=t-moved<8?moves+1:1;moved=t;
    if(moves>=3){handled=t;moves=0;return 'map';}
    if(shaken){handled=t;moves=0;return 'bow';}
  }
  function nap(t){
    if(t-wrapped<210)return;
    wrapped=t;
    return 'blanket';
  }
  function point(dx,dy,t,sass,random){
    const held=nearPaws;
    nearPaws=Math.abs(dx)<8&&dy>1&&dy<17;
    if(!held&&nearPaws&&t-grabbed>70){
      grabbed=t;
      if(random()<.21*sass)return 'paws';
    }
  }
  function update(input,t,continuing){
    const source=input.source,nextMuted=!!source?.muted||source?.volume===0;
    const level=source?.volume;
    const card=!!(input.media&&input.preferences?.widget);
    const words=!!(card&&input.preferences?.lyrics);
    const closed=(widget&&!card||lyrics&&card&&!words)&&!input.playerOpen;
    const silence=nextMuted&&!muted;
    const change=Number.isFinite(volume)&&Number.isFinite(level)&&Math.abs(level-volume)>.026;
    volume=level;muted=nextMuted;widget=card;lyrics=words;
    if(!continuing){swings=0;return;}
    if(change){swings=t-slid<=1.23?swings+1:1;slid=t;}
    if(silence&&t-ears>9){ears=t;swings=0;return 'checkEars';}
    if(swings>=3&&t-ears>9){ears=t;swings=0;return 'volume';}
    if(closed&&t-tug>26){tug=t;return 'tug';}
  }
  function reset(){taps=swings=moves=0;hardHat=Infinity;}
  return {press,after,landed,nap,point,update,reset};
}

const peak=(t,c,r)=>smooth(r,0,Math.abs(t-c));
const hold=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);
export const replies={
  helmet:4.22,map:4.83,blanket:4.88,checkEars:2.97,volume:2.72,tug:1.87,paws:1.77
};
export function replyPose(p,kind,t){
  const start=peak(t,.116,.109),show=hold(t,.03,.22,.79,.98);
  const look=hold(t,.133,.31,.66,.88),leave=peak(t,.854,.13);
  p.item=show;
  switch(kind){
    case 'helmet': {
      const on=peak(t,.224,.067),adjust=hold(t,.37,.49,.61,.74);
      p.item=hold(t,.059,.216,.827,.977);
      p.earL+=.38*on+.17*show;p.earR+=.67*on+.12*show;
      p.bow+=.181*on;
      p.lookY-=start+adjust*.96;p.lookX+=.62*adjust;
      p.squash+=.132*on-.044*peak(t,.31,.111);p.blink+=on;
      p.roll+=.116*adjust-.06*show;
      p.coverR+=1.06*adjust;p.reachR+=1.26*adjust;
      p.alert-=.48*look;p.wink+=.7*adjust;
      p.turn-=.14*peak(t,.741,.156);p.nod+=.11*leave;break;
    }
    case 'map': {
      const across=hold(t,.188,.28,.32,.423)-hold(t,.372,.47,.64,.72);
      const doubleTake=peak(t,.557,.09);
      p.coverL+=.294*show;p.coverR+=.26*show;
      p.lookY+=.94*look-1.16*doubleTake;p.lookX+=.91*across;
      p.turn+=.17*across;p.nod+=.173*look-.231*doubleTake;
      p.alert+=.9*doubleTake;p.worry+=.86*look;p.roll-=.112*across;
      p.earL+=.33*look-.2*doubleTake;p.earR-=.13*look;
      p.mouth+=.235*doubleTake;p.round+=look;
      p.write=across;p.blink+=start+peak(t,.714,.035);
      p.lean+=23*across;p.squash+=.083*leave;break;
    }
    case 'blanket': {
      const open=hold(t,.02,.089,.239,.31),peek=hold(t,.61,.65,.73,.79);
      const pull=hold(t,.264,.422,.731,.91);
      p.item=hold(t,.189,.355,.8,.983);
      p.wink+=open+.91*peek;p.blink+=hold(t,0,.001,.777,.991)*(1-open-.72*peek);
      p.lookY-=.62*open+.89*peek;p.lookX-=.54*open;
      p.alert-=.6*open;p.worry+=.54*open;
      p.coverL+=.42*p.item+.14*pull;p.coverR+=.367*p.item+.19*pull;
      p.nod+=.17*show;p.roll+=.155*show-.22*pull;p.squash+=.08*show;
      p.earL+=.44*show;p.earR+=.56*show;p.adjust+=pull;
      p.joy+=.86*pull;p.bow+=.085*pull;break;
    }
    case 'checkEars':case 'volume': {
      const test=kind==='checkEars';
      const first=hold(t,.023,.129,.28,.414),second=hold(t,.324,.468,.614,.72);
      const loud=first+.93*hold(t,.434,.54,.609,.72);
      const lean=hold(t,.228,.371,.421,.51)+hold(t,.66,.795,.862,.99);
      const left=test?first:loud,right=test?second:loud;
      p.coverL+=1.035*left;p.coverR+=1.037*right;
      p.reach+=1.04*left;p.reachR+=1.08*right;
      p.earL+=.42*left;p.earR+=.46*right;
      p.roll+=test?.187*(second-first):.179*lean-.09*loud;
      p.nod+=test?.096*(left+right):.127*loud-.094*lean;
      p.lookX+=test?.87*(right-left):-lean;
      p.turn+=test?.134*(right-left):-.177*lean;
      p.lean-=test?22*first-28*second:91*lean;
      p.lookY-=test?.79*(left+right):.45*lean;
      p.blink+=test?peak(t,.31,.061):loud;
      p.wink+=test?.76*first:0;p.worry+=.68*show;
      p.alert+=.65*leave;p.round+=leave;p.mouth+=.213*leave;
      break;
    }
    case 'tug': {
      const pull=peak(t,.416,.135)+.84*peak(t,.655,.128);
      p.lookX-=show;p.lookY-=.53*show;
      p.turn-=.217*show;p.roll-=.18*show-.143*pull;
      p.left+=1.045*look-.33*pull;p.strokeL+=.73*look-.82*pull;
      p.lean-=86*look-53*pull;p.lift+=36*pull;
      p.blink+=.68*pull;p.worry+=.87*show;p.earL+=.31*pull;
      p.please+=.45*leave;break;
    }
    case 'paws': {
      const close=hold(t,.159,.29,.539,.665);
      p.lookY+=.91*show;p.nod+=.164*show;p.alert+=.93*show;
      p.coverL+=.49*close;p.coverR+=.46*close;p.fold+=.89*close;
      p.left+=.23*(start+leave);p.right+=.27*(start+leave);
      p.earL+=.39*close;p.earR+=.26*close;p.joy+=show;
      p.blink+=peak(t,.292,.081);p.squash+=.107*start;p.lift+=69*leave;
      break;
    }
  }
}
