import {clamp,smooth} from './surface.mjs';

// A press animation can outlive the next dock state. It must not send commands or start recording.
export function createTouch() {
  let down=-10,orbit=-30,first=-10,count=0,direction=1;
  function press(t){
    if(t-down>.44||t-first>1.36){count=0;first=t;}
    down=t;
    if(++count>=5&&t-orbit>8){
      orbit=t;count=0;direction=-direction;return 3.4;
    }
    return .72;
  }
  function apply(p,t,busy) {
    const age=t-down;
    if(age>=0&&age<.43){
      const dent=smooth(0,.044,age)*smooth(.242,.091,age);
      const spring=smooth(.126,.204,age)*smooth(.40,.218,age);
      p.squash+=.164*dent-.067*spring;
      p.nod+=.14*dent-.094*spring;
      p.earL+=.6*dent-.22*spring;p.earR+=.46*dent-.18*spring;
      p.bow+=.152*dent-.071*spring;
      p.blink=Math.max(p.blink,.997*dent);
      p.joy+=.82*dent;
      p.lift+=37*spring;
      p.left+=.32*spring;p.right+=.28*spring;
    }
    const u=(t-orbit)/2.83;
    if(u<0||u>=1)return;
    const a=smooth(.015,.12,u)*smooth(.99,.73,u);
    const phase=direction*16.8*(u-.32*u*u);
    p.moons=a;p.orbit=phase;
    const spin=a*(busy?.41:1);
    p.roll+=.19*spin*Math.sin(phase);
    p.turn-=.151*spin*Math.cos(phase);
    p.earL+=.39*spin;p.earR+=.52*spin;
    p.lookX+=spin*Math.sin(phase);p.lookY-=.96*spin;
    p.worry+=.63*spin;p.mouth+=.26*spin;p.round=clamp(p.round+spin);
    p.blink+=smooth(.78,.841,u)*smooth(.938,.85,u);
  }
  return {press,apply,spinning:t=>t-orbit<2.83,reset(){down=first=-10;orbit=-30;count=0;}};
}
