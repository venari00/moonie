import {smooth,clamp} from './surface.mjs';

const hit=(t,c,r)=>smooth(r,0,Math.abs(t-c));
const span=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);
export const curiosities={knock:3.63,bonk:4.37,pixel:5.71,seam:5.18,photo:6.49,gold:7.68};
export function discover(p,kind,t){
  const show=span(t,.01,.16,.77,.99);
  const see=span(t,.12,.28,.64,.86);
  const touch=hit(t,.16,.114),letGo=hit(t,.823,.132);
  p.item=show;
  switch(kind){
    case 'knock':{
      const tap=hit(t,.312,.087)+hit(t,.487,.074);
      const listen=span(t,.593,.691,.778,.929);
      p.turn-=.082*show;p.lookX-=.44*see;p.lookY-=.57*show;
      p.nod-=.091*show-.133*tap;p.lean-=68*listen;p.roll-=.196*listen;
      p.left+=.19*touch;p.coverL+=.626*see+.165*tap;
      p.fold+=.77*tap;p.alert+=.94*listen;
      p.blink+=.68*tap;p.earL-=.38*listen;p.earR+=.21*listen;
      p.lift+=83*see-19*tap;p.mouth+=.19*listen;p.round+=listen;
      break;
    }
    case 'bonk':{
      const rush=span(t,.06,.226,.251,.32);
      const whack=hit(t,.274,.043);
      const back=hit(t,.361,.128),land=hit(t,.488,.071);
      const seeStars=span(t,.289,.383,.71,.96);
      const wing=Math.sin(69*t);
      p.turn+=.17*rush-.171*back;
      p.roll-=.189*rush-.14*back-.126*seeStars*Math.cos(24*t);
      p.shift+=54*rush-157*back;
      p.lean+=68*whack-37*back;
      p.lift+=222*rush+131*back;p.squash+=.156*whack+.12*land+.084*hit(t,.065,.06);
      p.left+=.91*rush+.39*back;p.strokeL+=.86*wing*rush;
      p.earL+=.34*back+.43*land+.34*seeStars;p.earR+=.79*whack+.46*seeStars;
      p.blink+=span(t,.226,.267,.354,.458)+hit(t,.829,.07);
      p.lookX+=rush+seeStars*Math.sin(26*t);
      p.lookY-=.94*seeStars;p.worry+=seeStars;p.mouth+=.31*back;p.round+=back;
      p.moons+=seeStars;p.orbit=-20*clamp((t-.269)*1.36);break;
    }
    case 'pixel':case 'seam':{
      const near=kind==='seam';
      const inspect=span(t,.27,.404,.754,.891),zoom=hit(t,.536,.089);
      p.item=span(t,.04,.136,.812,.96);
      p.lookX-=near?.318*show:show;p.lookY+=(near?1:-.33)*show;
      p.nod+=near?.223*show-.076*zoom:-.071*show+.104*zoom;
      p.turn-=near?.117*show:.212*see;p.roll-=(near?.143:.091)*show;
      p.earL+=.37*touch+.27*inspect;p.earR+=.27*letGo;
      p.adjust+=inspect;p.write+=zoom;
      p.coverL+=(near?.269:.233)*inspect;p.coverR+=near?.265*inspect:0;
      p.left+=near?0:.14*inspect;
      p.alert+=.73*inspect;p.worry+=.84*inspect;
      p.wink+=.967*inspect;p.blink+=hit(t,.219,.047)+hit(t,.831,.045);
      p.mouth+=.216*zoom;p.round+=.95*inspect;break;
    }
    case 'photo':{
      const across=span(t,.166,.283,.317,.42)-span(t,.359,.459,.484,.55)+
        span(t,.49,.579,.59,.66)-span(t,.616,.703,.726,.785);
      const approval=hit(t,.827,.066);
      p.lookX+=.97*across;p.turn+=.174*across;p.roll+=.094*across;
      p.nod+=.118*show+.113*approval;p.lookY+=.87*show;
      p.coverL+=.135*show;p.coverR+=.145*show;
      p.bow-=.121*across;p.earL+=.337*touch;
      p.blink+=approval+hit(t,.399,.036);p.joy+=.91*letGo;
      p.write+=across;p.glint=(t-.817)*10;break;
    }
    case 'gold':{
      const detach=span(t,.194,.316,.686,.834);
      const touchBow=span(t,.073,.156,.207,.341)+span(t,.687,.816,.84,.949);
      const rub=span(t,.341,.411,.591,.673);
      const shine=hit(t,.681,.064),hand=Math.sin(74*t)*rub;
      p.item=span(t,.092,.154,.876,.981);
      p.coverL+=.993*touchBow+.32*detach;
      p.reach+=1.07*touchBow;p.roll-=.136*touchBow+.064*shine;
      p.coverR+=.37*detach+.063*hand;
      p.write+=hand;p.adjust+=detach;
      p.lookX-=.79*touchBow+.33*detach;p.lookY+=.93*detach-.94*touchBow;
      p.bow+=.124*touchBow-.07*hit(t,.881,.064);
      p.wink+=touchBow;p.blink+=.86*rub;p.joy+=.73*detach;
      p.nod+=.105*rub-.116*shine;p.earL+=.217*rub;p.earR-=.24*shine;
      p.glint=(t-.874)*17;break;
    }
  }
}
