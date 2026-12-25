import {clamp, smooth} from './surface.mjs';

// Durations are in seconds. The spring carries joint velocity across a gesture change.
export const duration = {
  wake:1.72, stretch:2.36, hover:2.48, yawn:2.17, ear:.86, peek:1.68,
  blink:.245, double:.50, wink:.65, sneeze:1.06, bow:1.48, tuck:1.75,
  tiptoe:1.86, sway:2.12, nod:.80, preen:1.72, wonder:1.76, listen:1.3,
  present:1.16, dodge:.74, pressed:.39, done:1.21, puzzled:1.92,
  retry:1.82, track:1.09, pause:1.1, look:.98
};
const ordinary=['ear','peek','listen','nod','tuck','sway','wonder','preen','look','bow','tiptoe'];
const special=['hover','sneeze','stretch','wink','yawn'];
export function choose(random, last, quiet) {
  const choices=!quiet&&random()<.22 ? special : ordinary;
  const i=Math.floor(random()*choices.length);
  return last===choices[i]?choices[(i+1)%choices.length]:choices[i];
}
const TAU=Math.PI*2;
const envelope=(t,inEnd=.23,outStart=.62,end=1)=>smooth(0,inEnd,t)*smooth(end,outStart,t);
const peak=(t,center,radius)=>smooth(radius,0,Math.abs(t-center));
const blink=t=>envelope(t,.26,.46,.99);
function reach(p,side,value) {
  if(side<0)p.left+=value;
  else p.right+=value;
}
function twitch(p,side,value) {
  if(side<0)p.earL+=value;
  else p.earR+=value;
}

export function gesture(p, name, t, side, strength=1) {
  if (t<0 || t>=1) return;
  const a=envelope(t)*strength, drift=Math.sin(t*TAU), glance=envelope(t,.13,.6,.87);
  switch(name) {
    case 'blink': case 'double':
      p.blink=Math.max(p.blink,name==='double'?Math.max(blink(t*2.55),blink((t-.53)*2.25)):blink(t));
      break;
    case 'wink':
      p.wink+=envelope(t,.21,.58,.92);p.joy+=a;
      p.roll-=.105*a;p.earL+=.3*a;p.bow+=.08*a;break;
    case 'ear':
      twitch(p,side,(.46*peak(t,.23,.22)-.18*peak(t,.53,.21)+.14*peak(t,.74,.17))*strength);
      p.lookX+=.35*side*a;p.nod-=a*.045;break;
    case 'stretch': case 'wake': {
      const stretch=envelope(t-.18,.28,.48,.8), pinch=peak(t,.16,.16);
      p.squash+=.08*pinch-.08*stretch;
      p.nod+=.08*pinch-.13*stretch;
      p.earL+=.37*pinch-.24*stretch;p.earR+=.3*pinch-.2*stretch;
      p.blink=Math.max(p.blink,envelope(t,.09,.41,.59));
      p.roll+=side*.08*drift*stretch;p.left+=.83*stretch;p.right+=.74*stretch;
      p.alert+=.76*peak(t,.7,.26);p.joy+=stretch*.78;
      break;
    }
    case 'hover': {
      const ready=peak(t,.095,.092),rise=envelope(t-.105,.17,.56,.76);
      const land=peak(t,.867,.085),flap=TAU*5.4*(t-.15);
      p.squash+=.12*ready-.042*rise+.14*land;
      p.lift+=rise*(381+39*Math.sin(flap-1.3));
      p.shift-=rise*(44+66*Math.sin(t*TAU));
      p.left+=rise*(.91+.073*Math.sin(flap-1.2));
      p.right+=rise*(.92+.061*Math.sin(flap-1.35));
      p.strokeL+=rise*Math.sin(flap);
      p.strokeR+=rise*Math.sin(flap-.16);
      p.roll+=side*.11*rise*drift;
      p.blink=Math.max(p.blink,peak(t,.085,.06),peak(t,.87,.064));
      p.lookY+=rise*(1.18*peak(t,.74,.23)-.7*peak(t,.28,.19));
      p.nod+=rise*(-.14+.27*peak(t,.74,.23));
      p.joy+=rise;p.alert+=.94*rise;
      p.mouth+=.34*peak(t,.32,.17);p.turn+=side*.146*drift*rise;
      p.earL+=.46*land+.24*rise;p.earR+=.44*land+.16*rise;
      break;
    }
    case 'sneeze': {
      const inhale=peak(t,.34,.32), puff=peak(t,.58,.12);
      p.nod-=.23*inhale-.32*puff;p.squash+=.18*puff-.054*inhale;
      p.blink+=peak(t,.56,.22);p.mouth+=.56*inhale+.7*puff;p.round+=a;
      p.earL+=puff*.81;p.earR+=puff*.79;p.left+=.55*puff;p.right+=.52*puff;
      p.lift+=198*peak(t,.715,.139);p.squash+=.092*peak(t,.876,.101);
      break;
    }
    case 'yawn':
      p.blink=Math.max(p.blink,envelope(t,.18,.72,.97));
      p.mouth+=envelope(t-.08,.23,.49,.77)*(.87+.108*drift);p.round+=a;
      p.roll-=side*a*.09;p.nod-=.145*a;p.earL+=.33*a;p.earR+=.31*a;
      reach(p,side,.24*a);break;
    case 'present':
      p.turn-=.19*a;p.nod-=.12*a;p.lookX-=glance;p.lookY-=.6*glance;
      p.joy+=a;p.alert+=.65*a;reach(p,-1,.86*a);
      p.roll+=.11*a;p.glint=2*t-1;break;
    case 'pressed':
      p.squash+=.116*a;p.blink+=peak(t,.39,.33);p.earL+=.41*a;p.earR+=.3*a;break;
    case 'dodge':
      p.lean-=side*58*a;p.lookX+=side*glance;p.roll+=side*.12*a;
      p.alert+=a;twitch(p,side,.46*a);p.wink+=peak(t,.57,.21);break;
    case 'done':
      p.joy+=a;p.blink+=envelope(t,.21,.52,.73);
      p.nod+=.17*peak(t,.43,.21)-.12*peak(t,.72,.26);
      p.lift+=109*peak(t,.29,.22);p.squash+=.082*peak(t,.55,.16);
      p.left+=.36*a;p.right+=.3*a;p.glint=clamp((t-.3)*2,0,1)*2-1;
      break;
    case 'puzzled': case 'retry':
      p.roll+=side*(.23*a-.12*peak(t,.74,.19));p.earL+=.61*a;
      p.earR-=.2*a;p.worry+=.91*a;p.lookY-=.61*glance;
      p.blink+=peak(t,.66,.086);p.mouth+=.24*a;p.round+=.9*a;
      if(name==='retry'){p.nod+=.16*a;p.squash+=.061*a;}
      break;
    case 'pause':
      p.nod+=.12*peak(t,.28,.24);p.roll+=.07*a;p.blink+=peak(t,.48,.143);
      p.earL+=.21*a;p.earR+=.18*a;break;
    case 'track':
      p.squash+=.08*peak(t,.21,.19);p.lift+=90*peak(t,.5,.27);
      p.earL-=.24*a;p.earR-=.19*a;p.turn+=.18*a*side;
      p.lookY-=.57*a;p.alert+=a;p.glint=2*t-1;break;
    case 'bow':
      p.bow+=.19*drift*a;p.lookX-=glance*.85;p.lookY-=glance*.85;
      p.coverL+=.99*envelope(t-.04,.35,.57,.88);p.roll-=.11*a;
      p.reach+=envelope(t-.07,.37,.55,.8);
      p.earL+=.26*drift*a;p.glint=2*t-1;break;
    case 'tuck': case 'preen':
      p.nod+=.18*a;p.turn+=.16*side*a;p.lookY+=glance*.9;p.roll+=.13*side*a;
      p.blink+=envelope(t-.11,.22,.36,.6);
      reach(p,side,name==='tuck'?-.103*a:.36*a);twitch(p,-side,.26*a);break;
    case 'tiptoe':
      p.squash-=.077*a;p.lookY-=.86*glance;p.nod-=.09*a;p.alert+=.78*a;
      p.lean+=side*48*drift*a;break;
    case 'nod': case 'sway':
      p.roll+=side*.092*drift*a;p.nod+=.121*peak(t,.48,.41);
      p.joy+=.38*a;p.earL+=.16*a;break;
    case 'wonder': case 'listen': case 'peek': case 'look':
      p.turn+=side*(name==='peek'?.18:.082)*a;p.roll+=side*(name==='look'?.04:.132)*a;
      p.lookX+=side*glance;p.lookY-=.52*glance;p.alert+=.8*a;twitch(p,side,-.25*a);
      if(name==='listen')twitch(p,-side,.38*a);
      if(name==='wonder'){p.mouth+=.22*a;p.round+=a;}
      break;
  }
}
