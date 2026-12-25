import {smooth} from './surface.mjs';

const peak=(t,c,r)=>smooth(r,0,Math.abs(t-c));
const hold=(t,a,b,c,d)=>smooth(a,b,t)*smooth(d,c,t);
const oscillate=(t,n)=>Math.sin(t*Math.PI*2*n);
const wings=(p,reach,stroke=0)=>{
  p.left+=reach;p.right+=reach*.97;
  p.strokeL+=stroke;p.strokeR+=stroke*.93;
};

export function puppyEyes(p,amount,seconds){
  const a=amount;
  const shift=peak(seconds,1.9,.32);
  const tap=peak(seconds,1.35,.19)+.73*peak(seconds,1.71,.16);
  p.please=a;
  p.shimmer=a*(Math.sin(seconds*6.83)*.47+Math.sin(seconds*16.11)*.48);
  p.coverL+=a*(.423+tap*.048);p.coverR+=a*(.391+.039*tap);
  p.earL+=.61*a;p.earR+=a*(.46-.31*shift);p.bow+=.117*a;
  p.squash+=.049*a;p.turn-=.036*a;
  p.nod+=a*(.119-.082*shift);
  p.roll+=a*(.125+.039*Math.sin(seconds*1.48));
  p.lookX=p.lookX*(1-a)+a*(.26*shift-.11);
  p.lookY=p.lookY*(1-a)-.901*a;
  p.alert+=.94*a;p.worry+=.96*a;p.joy+=.31*a;
  p.mouth+=.083*shift*a;
}

// Apply normalized clips before inertia. Align handheld props with the same tangent frames as the face.
export function special(p,kind,t,side,context,pulse) {
  const a=hold(t,0,.16,.79,1),b=hold(t,.1,.27,.68,.89),lead=peak(t,.125,.12);
  // Keep rhythmic head and baton movement on the foot clock; entrances, exits and nonmusical gestures use
  // normalized clip time.
  const inTime=pulse!=null&&['conduct','jazz','metal','bass','chain'].includes(kind);
  const sway=inTime?oscillate(pulse,.25):oscillate(t,2);
  const swing=inTime?oscillate(pulse+.52,.5):oscillate(t,4);
  const tap=inTime?pulse+.25:t*7;
  const bounce=oscillate(tap,1);
  const cover=(x,y=x)=>{p.coverL+=x;p.coverR+=y;};
  const jump=(center,height)=>{
    const leap=peak(t,center,.164),ready=peak(t,center-.182,.083),land=peak(t,center+.174,.078);
    p.lift+=height*leap;p.squash+=.116*ready-.038*leap+.098*land;
    p.earL+=.43*land+.26*ready;p.earR+=.39*land+.08*ready;
    p.nod+=.123*land-.11*leap;p.blink+=.72*ready;
  };
  p.item=a;
  switch(kind) {
    case 'puppy':
      p.blink+=peak(t,.119,.066)+peak(t,.832,.045);
      p.squash+=lead*.089;p.nod+=lead*.083;
      puppyEyes(p,hold(t,.116,.249,.784,.948),t*5.67-.83);
      p.breath+=.017*peak(t,.57,.152);break;
    case 'hello': {
      const wave=hold(t,.255,.349,.549,.689),ack=context==='answered';
      const stretch=ack?0:hold(t,.56,.72,.815,.964);
      p.blink+=hold(t,0,.04,.123,.204)+.96*stretch;p.squash+=lead*.086;
      p.nod-=.16*hold(t,.08,.25,.414,.684)+.195*stretch;
      p.joy+=a;p.alert+=.72*wave;
      p.roll+=side*.079*a-.097*stretch;
      wings(p,.72*peak(t,.216,.138));
      p.left+=wave*.91+.812*stretch;
      p.strokeL+=.85*oscillate(t,9)*wave+.51*stretch;
      if(ack){p.wink+=peak(t,.719,.082);p.coverL+=.342*peak(t,.776,.17);}
      else{
        p.right+=.879*stretch;p.strokeR+=.654*stretch;
        p.lookX-=.89*peak(t,.564,.112);p.worry+=.37*peak(t,.568,.1);
        p.mouth+=.41*stretch;p.round+=.684*stretch;
        p.lift+=111*stretch;p.earL+=.37*stretch;p.earR+=.28*stretch;
        p.squash+=.081*peak(t,.912,.08);
      }
      break;
    }
    case 'question':
      jump(.39,246);p.left+=.98*hold(t,.16,.28,.71,.96);
      p.strokeL+=b*(.78+.21*swing);p.right+=.26*b;
      p.roll-=.099*a;p.earR+=.36*b;
      p.mouth+=.42*peak(t,.51,.19);p.round+=b;
      p.alert+=a;p.lookY-=a;p.lookX-=.74*a;break;
    case 'typing':
      p.nod+=b*(.13+.065*oscillate(t,12));p.lookY+=b;
      p.lookX+=sway*b*.71;p.glasses+=a;
      cover(b*(.25+.108*oscillate(t,16)),b*(.25-.108*oscillate(t,16)));
      p.earL+=b*(.14+.18*bounce);p.earR+=b*(.13-.15*bounce);break;
    case 'copy':
      p.turn+=.17*a;p.lookY+=b;p.nod+=.11*b;
      cover(.19*b,.304*b);p.blink+=peak(t,.65,.066);
      p.joy+=b;p.bow+=.096*sway*b;break;
    case 'tabs':
      p.lookY-=b;p.earL+=.31*a;p.earR+=.52*a;p.worry+=b;
      p.squash+=.145*hold(t,.26,.6,.74,.9);p.roll+=.12*b*sway;
      p.blink+=peak(t,.51,.09)+peak(t,.65,.08);wings(p,b*.41);
      p.lift+=106*peak(t,.88,.087);break;
    case 'undo': case 'replay': case 'offended': case 'avert':
      p.worry+=b*(kind==='offended'?1:.45);
      p.lookX+=(kind==='replay'?-.93:.85)*b;
      p.turn+=a*(kind==='undo'?.194*sway:kind==='replay'?-.28:.28);
      p.earL+=.38*b;p.earR-=.15*b;p.roll-=.14*a;
      p.blink+=kind==='avert'?a:peak(t,.69,.128);
      if(kind==='avert')cover(.38*b,.83*b);
      p.alert+=kind==='replay'?.65*b:-.61*b;break;
    case 'code':
      p.glasses+=a;p.lookY+=b;p.nod+=.11*b;
      p.turn+=.14*b*side;
      cover(b*.235,b*(.23+.068*oscillate(t,11)));
      p.earR+=.22*sway*b;break;
    case 'parcel': case 'delivered': {
      const heavy=kind==='parcel'?a*(.37+.63*t):a*smooth(.53,.26,t);
      p.squash+=heavy*(.14+.024*bounce);
      p.breath+=.014*heavy;p.nod-=.1*heavy;p.worry+=heavy;
      p.roll+=heavy*.08*sway;p.earR+=.53*heavy;p.earL+=.47*heavy;
      cover(.39*heavy,.39*heavy);
      if(kind==='delivered'){
        const wipe=peak(t,.65,.19);
        p.item*=smooth(.59,.34,t);p.coverL+=.97*wipe;
        p.blink+=wipe;p.joy+=wipe;p.nod+=.129*wipe;
        p.lift+=69*peak(t,.43,.096);
      }
      break;
    }
    case 'charging':
      jump(.47,162);p.alert+=1.14*b;p.earL-=.3*b;p.earR-=.35*b;
      p.lean+=16*oscillate(t,17)*b;p.glint=2*t-1;
      wings(p,.48*b);p.joy+=b;break;
    case 'unplugged':
      cover(.194*a,.194*a);p.roll-=.16*b;p.lookY+=a;
      p.turn+=.15*sway*a;p.worry+=b;p.mouth+=.24*b;p.round+=b;break;
    case 'storm': case 'rain': case 'raincloud':
      p.lookY-=kind==='raincloud'?-.75*a:b;
      p.worry+=kind==='raincloud'?.95*a:.31*a;p.earR+=.36*a;
      p.roll+=.098*sway*a;p.turn-=.14*a;
      if(kind==='storm'){
        const scare=peak(t,.42,.15);jump(.435,143);cover(.95*scare,.82*scare);p.blink+=scare;
      }else if(kind==='rain')cover(.25*a,.16*a);
      break;
    case 'cold': case 'sleepycap': case 'festive':
      p.joy+=a*.72;p.blink+=kind==='sleepycap'?b:peak(t,.43,.065);
      p.squash+=.075*a;p.roll+=.118*a;
      p.earL+=.38*a;p.earR+=.3*a;
      if(kind==='cold')p.lean+=9*b*oscillate(t,26);
      if(kind==='festive'){p.left+=.74*b;p.strokeL+=.65*swing*b;}
      break;
    case 'heat':
      p.earL+=.41*a;p.earR+=.46*a;p.blink+=.75*b;
      p.mouth+=.49*b;p.left+=.54*a;p.right+=.5*a;
      p.strokeL+=.74*b*oscillate(t,10);p.strokeR+=.73*b*oscillate(t,10.2);break;
    case 'midnight':
      jump(.41,256);wings(p,.98*b,.48*b);p.joy+=a;p.lookY-=a;
      p.blink+=peak(t,.47,.19);p.mouth+=.64*b;break;
    case 'masked':
      p.lookX+=.83*b*sway;p.roll+=.126*sway*b;p.earR+=.42*b;
      p.glasses+=a;p.worry+=.47*a;p.wink+=peak(t,.64,.118);break;
    case 'popcorn': case 'bite': {
      const eat=kind==='bite'?b:peak(t,.41,.135)+peak(t,.711,.129);
      const hide=context==='hide'?hold(t,.26,.33,.65,.78):0;
      p.lookY-=a*.72;p.nod+=.09*eat+.19*hide;
      p.earL+=.44*hide;p.earR+=.42*hide;
      p.worry+=hide;p.blink+=hide*.85;
      p.mouth+=.48*eat;p.joy+=kind==='bite'?0:a*.34;
      p.squash+=.11*hide;
      cover(.23*a,.18*a+.37*eat);p.write+=eat;p.adjust+=hide;
      if(kind==='bite'){p.lookX+=b;p.alert+=b;}
      break;
    }
    case 'heart':
      p.joy+=a;p.blink+=b;p.nod+=.133*a;p.roll+=.14*a;
      p.squash+=.048*b;cover(.42*a,.41*a);p.earL+=.26*a;p.earR+=.33*a;break;
    case 'tissue':
      p.blink+=.78*b;p.worry+=a;p.nod+=.14*b;p.earL+=.41*a;p.earR+=.39*a;
      p.coverL+=.55*b;p.roll-=.11*b;break;
    case 'shades': case 'jazz':
      p.glasses+=a;p.adjust+=lead*.95;p.coverR+=.72*lead;
      p.turn+=.173*sway*a;p.roll+=.108*oscillate(t,1)*b;p.nod+=.084*swing*b;
      p.joy+=.37*b;break;
    case 'band':
      jump(.45,175);p.left+=.75*a;p.right+=.86*b;p.alert+=1.1*b;
      p.roll+=.18*a;p.turn-=.165*a;p.mouth+=.53*peak(t,.58,.18);break;
    case 'lightstick': case 'conduct':
      p.nod+=.093*swing*b;p.roll+=.071*sway*b;
      p.left+=.47*a;p.strokeL+=.54*swing*b;p.joy+=a;
      p.lookX-=.97*b;p.lookY+=.79*b*swing;p.write+=swing*a;break;
    case 'applaud': case 'encore':
      jump(.36,178);cover(b*(.214+.154*bounce));
      p.blink+=b;p.joy+=a;p.mouth+=.56*b;
      p.nod+=.081*b*bounce;p.earL+=.17*b*bounce;break;
    case 'stunned':
      p.roll+=.21*b;p.earL+=.42*b;p.earR-=.22*b;
      p.mouth+=.31*a;p.round+=a;p.worry+=.62*b;p.blink+=peak(t,.67,.119);break;
    case 'metal': case 'chain': case 'bass':
      p.nod+=.218*bounce*b;p.squash+=.063*bounce*b;
      p.earL+=.28*oscillate(tap-.266,1)*b;p.earR+=.3*oscillate(tap-.35,1)*b;
      p.bow+=.21*oscillate(tap-.294,1)*b;
      if(kind==='bass')p.lean+=36*oscillate(inTime?pulse:t,inTime?2:23)*b;
      if(kind==='chain')p.roll+=.19*sway*b;
      p.blink+=b;p.joy+=a;break;
    case 'polish':
      p.coverR+=.52*b;p.lookY+=b;p.nod+=.096*b;
      p.roll-=.109*a;p.glint=2*t-1;p.joy+=.47*a;p.wink+=peak(t,.69,.129);
      p.write+=oscillate(t,10)*b;break;
    case 'scratch':
      p.earL+=.64*a;p.earR-=.2*b;p.roll-=.23*a;p.turn+=.114*a;
      p.reach+=b*(1.07+.123*bounce);
      p.coverL+=b*(.99+.142*bounce);p.blink+=.8*b;p.wink+=.5*a;
      p.bow+=.112*b*bounce;p.joy+=peak(t,.81,.131);break;
    case 'balance':
      p.earR+=.23*a;p.roll+=.164*sway*a;p.lookY-=a;p.lookX+=.85*sway*a;
      p.lean-=62*a*sway;p.mouth+=.24*b;p.round+=b;
      p.left+=.51*peak(t,.85,.14);p.lookX-=peak(t,.84,.15);p.nod+=.19*peak(t,.9,.09);
      p.earL+=.39*peak(t,.9,.1);p.wink+=peak(t,.91,.072);break;
    case 'moth': case 'catch': case 'meteor':
      {const follow=kind==='meteor'?1-2*smooth(.2,.83,t):Math.sin(4*Math.PI*t-.23);
       p.lookX+=a*follow;p.lookY-=a*(.63+.38*swing);p.alert+=a;
       p.turn+=.23*follow*a;p.roll+=.167*follow*b;p.nod-=.118*a;}
      p.earL+=.31*lead;p.earR+=.39*peak(t,.59,.1);
      jump(.655,kind==='meteor'?97:234);
      wings(p,.82*peak(t,.65,.206),.66*b*bounce);
      break;
    case 'shadow':
      p.lookY+=a;p.lookX-=a;p.turn-=.18*a;p.nod+=.148*a;p.roll-=.16*b;
      p.left+=.32*b;p.worry+=a*.66;jump(.58,136);break;
    case 'pet':
      p.blink+=b;p.joy+=a;p.nod-=.15*b;p.squash+=.058*b;
      p.roll+=side*.132*b;p.lean+=side*55*a;p.earL+=.41*b;p.earR+=.35*b;break;
    case 'dizzy':
      p.moons=a;p.orbit=side*17*(t-.32*t*t);p.lookY-=.83*a;
      p.roll+=.242*a*sway;p.turn-=.18*a*swing;
      p.lean+=49*sway*b;p.squash+=.12*peak(t,.82,.147);
      p.earL+=.53*a;p.earR+=.29*a;
      p.worry+=a;p.mouth+=.27*b;p.round+=a;p.blink+=peak(t,.83,.14);break;
    case 'roost':
      p.invert+=a;p.blink+=b;p.earR+=.26*b;p.earL+=.32*b;
      cover(.29*b,.29*b);p.roll+=.14*a*sway;
      p.lift+=62*b;p.squash+=.057*b;break;
    case 'magus':
      p.nod-=.15*b;p.alert+=b;p.lookY-=a;p.glint=2*t-1;
      p.lift+=158*b;p.roll+=a*sway*.106;wings(p,.91*b,.41*swing*b);break;
    case 'coffee': {
      // Measure the ten-second break by elapsed time, not frame count.
      const seconds=t*19.6;
      const fly=hold(seconds,0,.7,1.71,2.27)+hold(seconds,11.3,11.9,14.19,15.04);
      const outside=hold(seconds,.71,1.89,11.89,13.7);
      p.item=hold(seconds,11.4,12.2,18.32,19.6);
      p.outside=outside;p.lift+=405*fly;
      p.turn+=.22*fly*(t<.4?1:-1);
      p.joy+=p.item;p.glint=2*t-1;
      wings(p,.94*fly,.8*fly*oscillate(t,47));
      const place=hold(seconds,13.77,14.32,14.96,15.83);
      const sip=hold(seconds,15.92,16.64,17.55,18.47);
      p.coverR+=(.28+.126*sip)*p.item*(1-fly);p.wink+=peak(t,.88,.026);
      p.left+=.52*peak(t,.796,.039);p.coverL+=.26*place;
      p.turn-=.22*place;p.lookX-=place;p.lookY+=place;
      p.blink+=peak(t,.866,.025);p.nod-=.103*peak(t,.867,.033);
      p.mouth+=.21*peak(t,.859,.023);p.round+=p.item;
      break;
    }
  }
}
