import {CX, curve, mix, panel, smooth} from './surface.mjs';
import {relief} from './membrane.mjs';
import {onGlass,writingWing} from './doodles.mjs';

// Body sections use height, half-width and half-depth. Extra rings keep the head and seat round at the poles.
const BODY = [
  [426,0,0],[431,108,102],[456,223,212],[508,340,320],[594,433,409],
  [725,499,466],[884,536,502],[1030,550,516],[1154,544,503],
  [1285,520,471],[1398,474,431],[1488,411,369],[1546,320,277],
  [1582,232,193],[1604,135,112],[1613,0,0]
];
const EAR = [
  [146,425,441],[157,389,474],[181,365,510],[231,344,562],
  [294,327,613],[374,305,669],[459,292,714],[525,292,735],
  [600,305,701],[670,342,624],[730,392,547],[755,449,495]
];
// Match each flight control to the same seam at rest. Height and sweep remain independent as the wrist leads
// the webbing.
const FAN = [
  // leading edge, trailing edge, bow across the membrane
  [-240,699,-240,710,  0],[-217,690,-226,782, -2],
  [-145,682,-201,897, -7],[ -72,693,-188,993,-12],
  [ -15,705,-171,1022,-15],[  45,730, -89,983,-17],
  [ 116,776, -20,1025,-13],[167,824,  22,1136,-11],
  [ 211,866,  47,1164,-10],[245,892, 103,1129, -7],
  [ 285,921, 171,1134, -4],[320,934, 230,1180,  0],
  [ 359,930, 279,1263,  7],[410,910, 344,1277, 13],
  [ 439,907, 444,1228, 14]
];
const WING = [
  // top x/y, bottom x/y, horizontal bow, depth
  [263,1096,233,1312,-6,  7],[270,1071,241,1353,-8, 34],
  [277,1066,261,1364,-5, 41],[301,1057,271,1434,-8, 67],
  [309,1051,291,1457,-5, 85],[322,1043,341,1429,-9, 90],
  [338,1045,367,1446,16,139],[353,1048,395,1498,22,175],
  [369,1046,419,1503,19,192],[385,1043,452,1468,5,194],
  [399,1041,479,1450,8,212],[409,1042,517,1460,16,231],
  [423,1046,566,1490,20,260],[437,1053,591,1480,27,279],
  [449,1065,601,1444,35,265]
];

const flip = (x, side) => side < 0 ? x : 1734 - x;

function makeBody(small) {
  const body = panel('body', small?24:32, small?19:25, (u, v) => {
    const [y, r, z] = curve(BODY, v);
    const angle = (u - .5) * 3.6;
    const x = CX + Math.sin(angle) * r;
    return [x, y, Math.cos(angle) * z];
  }, 'fur');
  for(const point of body.rest) {
    const {x,y,z}=point;
    point.underArm=smooth(953,1150,y)*smooth(1540,1400,y)*smooth(178,344,Math.abs(x-CX));
    point.shade+=smooth(226,2,z)*smooth(1439,961,y)*.23;
  }
  body.pose = (p, project) => {
    for (let j = 0; j < body.rest.length; ++j) {
      const {x,y,z,shade,underArm}=body.rest[j];
      const reach=x<CX?p.left:p.right;
      project(x,y,z,body.vertices,j*6,shade-underArm*.24*(1-reach));
    }
  };
  return body;
}

function makeEar(side,small) {
  const ear = panel('ear', small?9:14, small?15:22, (u,v) => {
    const [y, lo, hi] = curve(EAR, v), x = mix(lo,hi,u);
    const rim = Math.sin(Math.PI*u), z = 64 + 118 * Math.sin(Math.PI*v) * rim
      - 88 * Math.sin(Math.PI*v) * Math.sin(Math.PI*rim*.92) + (y-400) * .17;
    const tx = flip(x, side);
    const root = 664 - 229*smooth(.05,.98,u);
    // Reuse an earlier ear section where the lining disappears behind the head so the piping follows the curl.
    const section = v - Math.max(0,y-root+16)/1060;
    const [ty, inner, outer] = curve(EAR, section);
    const safe = mix(inner+2,outer-3,u);
    return [tx, y, z-164*smooth(353,662,y),flip(safe,side),ty,1-.35*smooth(387,691,y)];
  }, side<0?'ear':'photo');
  for(const point of ear.rest) {
    // Rotate the tip as one piece. Rotating the narrow cap ring by ring folds it into the lining.
    point.sweep=side*(.953-.26*smooth(.25,.95,point.v));
    point.bend=1-.52*smooth(.22,.92,point.v);
    point.rim=(point.u-.5)*smooth(.07,.34,point.v);
  }
  ear.pose = (p, project) => {
    const angle = side < 0 ? p.earL : p.earR, base = flip(524, side);
    let cs=1,sn=0;
    for (let j = 0; j < ear.rest.length; ++j) {
      const {x,y,z,v,shade,u,sweep,bend,rim} = ear.rest[j];
      if(!u) {
        const theta=angle*sweep;
        cs=Math.cos(theta);sn=Math.sin(theta);
      }
      const curl = bend*(p.nod*.6 + angle*.44) + angle*.077*rim;
      const dx = x-base, dy = (y-585)*Math.cos(curl);
      project(base + dx*cs - dy*sn, 585 + dy*cs + dx*sn + angle*angle*34*(1-v), z + (585-y)*Math.sin(curl),
        ear.vertices, j*6, shade * (1 - .19 * angle * (1-u)));
    }
  };
  return ear;
}

function makeShoulder(side,small) {
  // Extend the socket under the body so the wrist stays attached when the model turns.
  const joint=panel('shoulder',small?8:12,small?7:10,(u,v)=>{
    const t=(v-.5)*Math.PI, a=(u-.5)*Math.PI;
    const y=1046+124*Math.sin(t), radius=Math.cos(t);
    const x=353+92*Math.sin(a)*radius;
    const z=5+246*smooth(926,1064,y)*(1-smooth(.24,.86,u));
    return [flip(x,side),y,z,flip(335+(x-353)*.76,side),y,1-.12*u];
  });
  for(const point of joint.rest)point.weight=smooth(443,267,flip(point.x,side));
  joint.pose=(p,project)=>{
    const extend=side<0?p.left:p.right;
    const fold=smooth(.02,.56,extend);
    for(let j=0;j<joint.rest.length;j++){
      const {x,y,z,shade,weight}=joint.rest[j];
      project(x-side*fold*weight*105,y-extend*weight*20,z-fold*233,joint.vertices,j*6,shade);
    }
  };
  return joint;
}

function makeWing(side,small) {
  const wing=panel('wing',28,small?8:12,(u,v)=>{
    const [ax,ay,bx,by,bulge,depth] = curve(WING,u);
    const x=mix(ax,bx,v)+bulge*Math.sin(Math.PI*v);
    const y=mix(ay,by,v);
    const z=289+depth*.62+78*Math.sin(Math.PI*v)-111*v;
    const shoulder = smooth(.23,.02,u)*smooth(.68,.11,v);
    const textureX = Math.max(x,237+Math.min(30,Math.max(0,y-1333)*.9));
    return [flip(x,side),y,z-shoulder*87,flip(u<.14?textureX:x,side)];
  });
  for(const point of wing.rest) {
    const {u,v}=point;
    const [ax,ay,bx,by,bow]=curve(FAN,u);
    const sinV=Math.sin(Math.PI*v);
    point.openX=mix(ax,bx,v)+bow*sinV-110;
    point.edgeY=ay;
    point.openY=mix(ay,by,v)-36*sinV*u-799;
    point.web=smooth(0,.23,u);
    point.wrist=.48*smooth(.53,.06,u);
    point.arch=54+94*(1-u)+138*Math.sin(Math.PI*u)+relief(u,v);
    point.bow=sinV*point.web;
    point.push=(1-u)*(1-point.wrist/.48)*43;
    point.seam=(1-smooth(.02,.65,v))*smooth(.59,.94,u);
    point.root=smooth(.79,1,u);
    point.front=394+253*smooth(0,.62,v)+44*point.bow+35*u;
    point.column=Math.round(u*28);
  }
  // All vertices on a rib share the wrist angle, regardless of mesh density.
  const wristCos=new Float64Array(29), wristSin=new Float64Array(29);
  // Attach the baton at the same seam on both meshes so it follows the wrist and elbow.
  const handle=(small?2:3)*29+9;
  wing.side=side;
  wing.pose=(p,project)=>{
    const arm=side<0?p.left:p.right, tip=side<0?p.tipL:p.tipR;
    const pen=side<0&&p.trace>.0001&&onGlass(p.prop)&&p.prop!=='kissGlass'?writingWing(p,project):null;
    wing.exposed=Math.max(smooth(.12,.84,arm),pen?smooth(.16,.94,p.trace):0);
    const cover=side<0?p.coverL:p.coverR,reach=side<0?p.reach:p.reachR;
    const stroke=side<0?p.strokeL:p.strokeR, drag=side<0?p.dragL:p.dragR;
    const angle=arm*.87, cs=Math.cos(angle),sn=Math.sin(angle);
    const hinge=arm*.84, elbow=1-smooth(.03,.91,arm);
    const flex=Math.tanh((drag-stroke)*1.7);
    const curl=stroke*.51+(arm-.86)*.76+(tip-arm)*.34;
    const cx=Math.cos(curl),sx=Math.sin(curl),ch=Math.cos(hinge),sh=Math.sin(hinge);
    const swell=Math.sin(arm*Math.PI)*94, lock=smooth(.16,.73,arm), lift=smooth(0,.56,cover);
    for(let col=0;col<29;++col){
      const fold=flex*wing.rest[col].wrist;
      wristCos[col]=Math.cos(fold);wristSin[col]=Math.sin(fold);
    }
    let cb=1,sb=0,cc=1,ss=0;
    for(let j=0;j<wing.rest.length;++j) {
      const {x,y,z,u,v,openX,openY,web,column,bow,arch,push,seam,root,front}=wing.rest[j];
      if(!column){
        const bend=(tip-arm)*v*.85;
        cb=Math.cos(bend);sb=Math.sin(bend);
        if(cover>.001){
          const turn=-cover*(1.97+.25*v);
          cc=Math.cos(turn);ss=Math.sin(turn);
        }
      }
      const dx=flip(x,side)-334,dy=y-1038;
      const xx=dx*ch-dy*sb, yy=dy*cb+dx*sb;
      const spread=smooth(.12+.09*v,.95,mix(arm,tip,.54*v*(1-u)));
      // Rotate the wrist before the elbow. The fingers lead the web on the return stroke.
      const roll=flex*.27*v*web+(arm-.84)*.22;
      const cw=wristCos[column],sw=wristSin[column];
      const out=-244+openX*cw-openY*sw;
      const up=-241+openY*cw+openX*sw;
      const length=out*Math.cos(roll);
      const splayedX=354+length*cx-up*sx;
      const splayedY=1040+up*cx+length*sx-push*stroke+bow*flex*31;
      const splayedZ=arch+bow*(56+flex*42)+out*Math.sin(roll);
      let px=mix(334+xx*cs-yy*sn,splayedX,spread);
      let py=mix(1038+yy*cs+xx*sn,splayedY,spread);
      let pz=mix(z+dx*sh+swell*v,splayedZ,spread);
      const sewn=seam*elbow,tuck=lock*root;
      px=mix(px,423,sewn)+tuck*48;
      py=mix(py,1054+v*70,sewn);
      pz=mix(pz,385,sewn)-tuck*220;
      if(cover>.001) {
        const x0=px-386,y0=py-1092;
        px=386+x0*cc-y0*ss+45*cover;
        py=1092+x0*ss+y0*cc-24*cover;
        pz=mix(pz,front,lift);
        if(p.fold>.001){
          const wrist=p.fold*v*v;
          px+=126*wrist;
          py+=wrist*(side<0?24:59);
          pz+=side<0?wrist*87:0;
        }
        if(reach>.001){
          const lift=reach*smooth(0,.94,v);
          px-=lift*76;
          py-=lift*164;
        }
      }
      if(j===handle&&side<0&&(p.prop==='conduct'||p.prop==='lightstick'))project.cuff=[px,py,pz];
      project(flip(px,side),py,pz,wing.vertices,j*6,
        1+arm*(.17*(1-v)-.1)+(tip-arm)*.11 + spread*(stroke*.08+flex*.15*bow));
      if(pen)pen(wing.vertices,j*6,wing.rest[j]);
    }
  };
  return wing;
}

// Place the bow mesh in front of both the ear and the forehead. Its two loops turn independently.
const RIBBONS = [
  [[537,527,541,566],[492,509,500,600],[426,504,452,631],[379,520,394,645],[377,555,380,611]],
  [[568,488,599,537],[601,445,644,532],[651,388,710,506],[705,363,766,466],[736,400,771,453]],
  [[505,575,569,558],[481,610,550,610],[459,645,531,671],[437,681,512,712],[417,714,484,756],[405,740,473,768]],
  [[593,547,622,518],[631,572,664,502],[678,591,710,508],[728,609,751,513],[777,615,818,532]]
];

function makeBow(index,small) {
  const bow = panel('ribbon', small?6:10, small?9:14, (u,v) => {
    const [ax,ay,bx,by] = curve(RIBBONS[index],v);
    const knot = index === 2 ? [449,724] : [769,563];
    const notch = index < 2 ? 0 : smooth(.7,1,v)*Math.max(0,1-Math.abs(u*2-1));
    const x = mix(mix(ax,bx,u),knot[0],notch), y = mix(mix(ay,by,u),knot[1],notch);
    return [x,y,(index<2?388:353)+92*Math.sin(Math.PI*u)+76*v];
  });
  bow.pose = (p,project) => {
    const tail=index>=2;
    let c=1,s=0;
    for (let j=0;j<bow.rest.length;++j) {
      const {x,y,z,v,u} = bow.rest[j];
      if(!u) {
        const angle = p.bow * (tail ? 1 + .65*v : .35 + .34*v) - p.earL * .14;
        c=Math.cos(angle);s=Math.sin(angle);
      }
      const dx=x-570,dy=y-530;
      project(570 + dx*c-dy*s,530 + dx*s+dy*c, z + (tail?39:17)*v*p.bow,bow.vertices,j*6);
    }
  };
  return bow;
}

function makeCrescent(small) {
  const moon=panel('crescent',small?12:16,small?3:5,(u,v)=>{
    const a = Math.PI * 2*u, y = Math.sin(a) * 53*v;
    return [575 + Math.cos(a)*51*v,524 + y,540 - 43*v*v];
  });
  moon.pose = (p,project) => {
    for(let j=0;j<moon.rest.length;++j) {
      const {x,y,z}=moon.rest[j];
      const tilt=p.bow*.42-p.earL*.14;
      const glow = smooth(29,0,Math.abs(x+y-1090-p.glint*170));
      project(x-(y-524)*tilt,y+(x-575)*tilt,z,moon.vertices,j*6,1 + glow*.65);
    }
  };
  return moon;
}

// The dock model is at most 215 physical pixels tall. Reduce subdivisions between seams without removing
// fingers.
export function plush(small=false) {
  return [makeBody(small),makeEar(-1,small),makeEar(1,small),makeShoulder(-1,small),makeShoulder(1,small),
    makeWing(-1,small),makeWing(1,small),...RIBBONS.map((_,i)=>makeBow(i,small)),makeCrescent(small)];
}
