import {smooth} from './surface.mjs';

const TAU=Math.PI*2;
const hit=(t,beat,radius)=>smooth(radius,0,Math.abs(t-beat));
const hold=(t,start,inAt,outAt,end)=>smooth(start,inAt,t)*smooth(end,outAt,t);

function lead(p,side,reach,stroke=0,fold=0) {
  if(side<0){
    p.left+=reach;p.strokeL+=stroke;p.coverL+=fold;
  }else{
    p.right+=reach;p.strokeR+=stroke;p.coverR+=fold;
  }
}

// Start the weight shift before the downbeat to account for ear and wrist lag. Each eight-beat phrase returns
// to the base pose on the last upbeat.
export function danceFigure(p,figure,side,t,energy,bridge) {
  const strength=energy*hold(t,0,.45,7.49,8);
  const arc=Math.sin(t*Math.PI*.5),back=Math.sin((t-.56)*Math.PI*.5);
  switch(figure){
    case 0: {
      const close=strength*hold(t,.09,.66,2.86,3.83);
      const give=strength*hold(t,3.31,4.08,5.23,6.88);
      const reach=close*.43+give*.76;
      lead(p,side,-.125*close,.12*close,.48*close);
      lead(p,-side,reach,-.37*give+.16*back*close);
      p.turn+=side*(.12*close-.19*give);
      p.lean+=side*(26*close-52*give);
      p.lookX+=side*(.24*close-.63*give);
      p.nod-=.127*give;p.lookY-=.68*give;
      p.earL+=.37*give;p.bow-=.135*give*side;
      p.blink=Math.max(p.blink,.93*close);
      break;
    }
    case 1: {
      const steps=hold(t,0,.83,1.37,2)-hold(t,2,2.86,3.24,4);
      const shimmy=hold(t,4.2,4.67,6.64,7.62);
      const lean=strength*side*(steps+.52*shimmy*Math.sin(TAU*t));
      p.lean+=66*lean;p.turn+=.133*lean;p.roll+=.125*lean;
      p.earL+=.18*lean;p.earR-=.19*lean;
      p.left+=.175*strength-.207*lean;p.right+=.175*strength+.207*lean;
      p.strokeL+=.38*lean;p.strokeR-=.37*lean;
      p.squash+=.057*strength*hit(t,4,.39);
      p.wink+=.98*strength*hit(t,6.78,.33);
      break;
    }
    case 2: {
      const call=strength*(hit(t,1.03,.81)+.59*hit(t,2.23,.63));
      const answer=strength*(hit(t,4.01,.85)+hit(t,5.49,.72)+.6*hit(t,6.48,.62));
      lead(p,side,.76*call,-.68*call);
      lead(p,-side,.67*answer,-.44*answer);
      p.lookX+=side*.8*(call-answer);p.lookY-=.75*(call+answer);
      p.roll+=side*.163*(call-answer);p.nod-=.082*(call+answer);
      p.earR+=.235*call;p.earL+=.25*answer;
      p.bow+=.192*side*(call-answer);
      break;
    }
    case 3: {
      const gather=hit(t,2.43,.67),land=hit(t,5.96,.53);
      const air=hold(t,2.52,3.38,5.1,5.98)*strength;
      const beat=Math.sin(TAU*1.18*t);
      p.squash+=strength*(.114*gather+.082*land)-.046*air;
      p.nod+=strength*(.096*gather+.082*land)-.168*air;
      p.lift+=air*(bridge?195:133);
      p.earL+=strength*(.28*gather+.118*land);p.earR+=.27*air;
      p.roll+=.151*side*air*arc;
      lead(p,side,.82*air,air*(.44*beat-.39));
      lead(p,-side,.75*air,air*(.46*beat-.26));
      p.blink=Math.max(p.blink,air);
      p.joy+=air*.41;p.bow-=side*.12*air;
      break;
    }
    case 4: {
      // Half-time: use one slow wrist arc against the faster pulse.
      const reach=strength*hold(t,.36,1.76,4.84,6.54);
      const draw=Math.cos((t-1.65)*1.14);
      lead(p,side,.66*reach,.68*draw*reach);
      lead(p,-side,.16*reach,-.21*draw*reach,.2*reach);
      p.bow+=.13*back*reach;p.lookY+=.82*reach*draw;
      p.turn+=.167*reach*side;p.roll-=.119*reach*draw*side;
      p.earL-=.124*reach*draw;p.earR+=.192*reach*draw;
      p.lookX+=.65*side*reach;p.alert+=.424*reach;
      break;
    }
    case 5: {
      // Let the wing tips trail the elbows on the last accent.
      const accent=hit(t,1.5,.5)+hit(t,2.25,.39)+hit(t,5.48,.5)+hit(t,6.24,.38);
      const open=hit(t,3.12,.75)+hit(t,7.04,.71);
      const pulse=strength*(accent-.66*open);
      p.nod+=.204*pulse;p.earL+=.26*pulse;p.earR+=.221*pulse;
      p.squash+=.075*pulse;p.lift+=83*strength*open;
      p.roll+=.138*strength*side*back;p.lean+=49*strength*side*arc;
      p.blink=Math.max(p.blink,strength*hold(t,1,1.39,3.6,4.24));
      p.left+=strength*(.51*open+.15*accent);p.right+=.56*strength*open;
      p.strokeL-=.46*pulse;p.strokeR-=.54*pulse;
      break;
    }
  }
}
