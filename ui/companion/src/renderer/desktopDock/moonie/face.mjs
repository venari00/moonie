import {clamp, mix, smooth} from './surface.mjs';

export function oval(c, x, y, rx, ry, color) {
  c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fillStyle=color; c.fill();
}
export function shade(c, x, y, r, ...colors) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
}
export function stitch(c, width, color) {
  c.lineJoin='round'; c.lineCap='round'; c.lineWidth=width; c.strokeStyle=color; c.stroke();
}

// Place facial features in tangent frames on the head. Reflections move less than the eyes when the gaze
// shifts.
export function tangent(c, project, x,y,z, tilt, scale) {
  const points=new Float32Array(18);
  project(x,y,z,points);
  project(x+100,y,z-tilt,points,6);
  project(x,y+100,z+16,points,12);
  c.transform((points[6]-points[0])*.01*scale, (points[7]-points[1])*.01*scale,
    (points[12]-points[0])*.01*scale,(points[13]-points[1])*.01*scale,points[0],points[1]);
}

// Clip the reflection to the exposed bead, including during an uneven blink.
function puppyGleam(c,p,side,amount){
  const tremble=clamp(p.shimmer,-1,1);
  c.save();
  c.globalAlpha=amount;
  const sky=c.createLinearGradient(0,14,0,76);
  sky.addColorStop(0,'#acdaff00');sky.addColorStop(.72,'#aca7eb58');sky.addColorStop(1,'#f4daffa4');
  c.fillStyle=sky;
  c.beginPath();c.moveTo(-75,0);c.bezierCurveTo(-47,59,47,46,75,-1);
  c.lineTo(76,88);c.lineTo(-76,89);c.fill();
  const x=28+3*tremble-side*8,y=29+3*side-tremble*2;
  oval(c,x,y,23,22,shade(c,x,y,21,'#fffaff9e','#dcdfff46','#e8e9ff00'));
  oval(c,x,y,9.3+tremble,9.9+tremble,'#fff8fa');
  oval(c,x-19,y+10,4.1,4.2,'#fdf2ffbd');
  c.beginPath();c.moveTo(-50,43+tremble);c.quadraticCurveTo(-26,68,4,62);
  stitch(c,4.8,'#dbddffd9');
  c.globalAlpha*=.67+.19*tremble;
  oval(c,-17,-25,30,29,shade(c,-17,-25,30,'#fffaf1e1','#fffff859','#fff6ee00'));
  c.restore();
}

function eye(c, project, p, side, portrait) {
  const blink=clamp(p.blink + (side<0?p.wink:0)), joy=clamp(p.joy);
  const please=clamp(p.please);
  const large = 1 + p.alert*.067+please*.246;
  const x=867 + side*(246-11*please) + 30*p.lookX, y=908 + 25*p.lookY;
  c.save();
  tangent(c,project,x,y,465,side*46,large);
  c.rotate(side * (p.worry*.23+.13*please));
  const top = mix(-29 - p.alert*18-5*please, 14 - joy*10, blink);
  const arc = mix(-10 - p.alert*32-16*please, 59-joy*119, blink);
  const edge = 76 - blink*5 - 10*Math.max(0,p.alert)*(1-blink);
  c.globalAlpha=1-blink*.46;
  oval(c,0,-4,109,116,shade(c,0,-5,111,'#190005b0','#1900068a','#20000800'));
  c.globalAlpha=1;
  if (blink < .997) {
    c.save(); c.beginPath();
    c.ellipse(0,1,75,78,0,0,Math.PI*2); c.clip();
    c.beginPath();
    const rim=81;
    c.moveTo(-rim,top); c.quadraticCurveTo(0,top+arc,rim,top);
    // Shape the lower lid to meet the lash curve without flattening the glass.
    const aperture=(1-blink)**.83;
    const corner=mix(top,5,aperture),base=mix(top+arc/2,81,aperture);
    const reach=rim*mix(2/3,1,aperture),curve=rim*mix(1/3,.55,aperture);
    const fillet=mix(top+arc/3,47,aperture);
    c.lineTo(rim,corner);
    c.bezierCurveTo(reach,fillet,curve,base,0,base);
    c.bezierCurveTo(-curve,base,-reach,fillet,-rim,corner);c.clip();
    const iris=shade(c,-19,-22,114,'#181714','#080708','#090507','#3d080d');
    c.fillStyle=iris; c.fillRect(-95,-120,190,212);
    c.save();
    const dx=-p.lookX*4,dy=-p.lookY*2.5-3*Math.max(0,p.alert);
    c.translate(dx,dy);
    // Reflect the exposed lower arc only; reflecting the whole image doubles the catchlight.
    const gleam=shade(c,-18,-24,53,'#68645e','#1b1a19','#10101000');
    oval(c,-14,-27,53,46,gleam);
    c.drawImage(portrait,side<0?552:1040,880,140,96,-70,-28,140,96);
    c.restore();
    const shadeEdge=c.createLinearGradient(0,-55,0,-21+dy);
    shadeEdge.addColorStop(0,'#090607');shadeEdge.addColorStop(.78,'#100e0eec');
    shadeEdge.addColorStop(1,'#09060700');
    c.fillStyle=shadeEdge;c.fillRect(-82,-90,164,80);
    oval(c,0,0,80,80,shade(c,0,-3,82,'#12050700','#0c060600','#0b060600','#15050729','#160308f2'));
    if(please>.002)puppyGleam(c,p,side,please);
    c.restore();
  }
  // Sample the pile at a fixed scale as the seam moves, even when the eye is closed.
  c.save();
  c.beginPath();
  c.moveTo(-edge-6,top);
  c.bezierCurveTo(-76,-130,61,-141,edge+7,top);
  c.quadraticCurveTo(0,top+arc-1,-edge-6,top);
  c.clip();
  c.globalAlpha=clamp(1-p.alert*.31-blink*.16);
  c.drawImage(portrait,side<0?688:845,1088,199,198,-100,-122,199,198);
  const lid=shade(c,-34,-82+blink*22,138,side<0?'#ff94a17c':'#e66a7d66','#c92c4537','#570719c1');
  c.fillStyle=lid;c.fillRect(-93,-119,186,187);
  // Blend into the underlying fabric before the cropped edge of the lid becomes visible.
  c.globalAlpha=smooth(.24,0,blink)*clamp(1-p.alert*.69);
  if(blink<.24)c.drawImage(portrait,side<0?540:1032,798,162,72,-81,-110,162,72);
  // Follow the seam's curvature; a vertical gradient leaves a stripe on a closed lid.
  c.globalAlpha=1;
  c.beginPath();c.moveTo(-edge-5,top+3);c.quadraticCurveTo(0,top+arc+3,edge+5,top+3);
  stitch(c,50,'#48051220');stitch(c,32,'#39040f2e');stitch(c,18,'#29020b6d');
  c.save();c.setLineDash([1.6,3.1,2,4.5]);stitch(c,31,'#ff9aab22');c.restore();
  c.restore();
  c.beginPath();c.moveTo(-edge,top);c.quadraticCurveTo(0,top+arc,edge,top);
  stitch(c,17+blink*7,'#38041156');
  stitch(c,9+blink*5,'#19090e');
  c.save();c.setLineDash([3,6,2,4,5,5]);stitch(c,2.4,'#6d524e55');c.restore();
  c.scale(side,1);
  c.translate(edge-76,0);
  c.beginPath();c.moveTo(65,top+3);c.quadraticCurveTo(90,top+13,119,top-21);
  c.quadraticCurveTo(104,top+20,67,top+15);
  c.moveTo(67,top+21);c.quadraticCurveTo(92,top+31,125,top+22);
  c.quadraticCurveTo(98,top+47,67,top+31);
  c.fillStyle='#160f11';c.fill();stitch(c,6,'#130e0d');
  c.save();c.setLineDash([2,5]);stitch(c,2.7,'#5945428c');c.restore();
  c.restore();
}

function mouth(c,project,p) {
  const open=clamp(p.mouth), round=clamp(p.round), joy=clamp(p.joy);
  const sulk=clamp(p.fold),kiss=clamp(p.purse);
  const half=99+joy*21-round*35-sulk*12-31*kiss-21*clamp(p.please);
  const corners=mix(-28-joy*20+p.worry*36,19,sulk);
  const mid=-13+round*9+sulk*17-kiss*13, low=16+open*119, lip=25+open*7-round*16-sulk*21+kiss*19;
  c.save();
  tangent(c,project,867 + p.lookX*21,990+p.lookY*22,523,0,1);
  const smile=()=>{
    c.moveTo(-half,corners);
    c.bezierCurveTo(-half+9,lip,-22,lip,0,mid);
    c.bezierCurveTo(22,lip,half-9,lip,half,corners-18*sulk);
  };
  if(open>.015){
    c.save();c.beginPath();smile();
    c.bezierCurveTo(half*.65,low+open*39,-half*.65,low+open*39,-half,corners);
    c.fillStyle=shade(c,0,low,low+35,'#770f29','#310412','#15050b');
    c.fill();stitch(c,12,'#2a040b');c.clip();
    oval(c,6,low+13,half*.69,40,shade(c,-9,low-28,79,'#ffacb3','#de4e68','#8f132c'));
    c.restore();
  }
  // Anchor the fang to the smile on the viewer's right.
  const root=half*.66;
  c.beginPath(); c.moveTo(root-17,11);c.lineTo(root+20,4);
  c.quadraticCurveTo(root+18,30,root+9,51);
  c.quadraticCurveTo(root+4,56,root-17,11);
  c.fillStyle=shade(c,root+3,32,28,'#fffdf9','#f3ede6','#9e8b88');
  stitch(c,6,'#4a0c17');c.fill();
  c.beginPath();smile();stitch(c,20,'#45050d66');stitch(c,14,'#270b11');stitch(c,8,'#100b0b');
  c.save();c.setLineDash([4,5,2,3,6,8]);stitch(c,3.6,'#77514c62');c.restore();
  c.restore();
}
export function features(c, project, p, portrait) {
  for (const side of [-1,1]) {
    eye(c,project,p,side,portrait);
  }
  mouth(c,project,p);
}
