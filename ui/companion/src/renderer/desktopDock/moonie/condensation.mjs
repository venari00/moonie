import {glass,inkTip,penProgress,strokes} from './doodles.mjs';
import {camera,clamp,mix,smooth} from './surface.mjs';

const {x:cx,y:cy,w,h}=glass;
const radius=142;
const circle=(c,x,y,r)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();};
function surface(resolution){
  const canvas=new OffscreenCanvas(resolution,Math.round(resolution*h/w));
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.setTransform(canvas.width/w,0,0,canvas.height/h,canvas.width/2,canvas.height/2);
  c.lineJoin=c.lineCap='round';
  return c;
}

// Generate dew on a transparent pane without reading the desktop. Allocate it on the first exhale and release
// it after the last drop evaporates.
function mist(c){
  let state=990987;
  const draw=()=>((state=Math.imul(1664525,state)+1013904223|0)>>>0)/4294967296;
  const {width,height}=c.canvas;
  const pixels=c.createImageData(width,height);
  const b=pixels.data;
  for(let j=0,k=0;j<height;j++){
    const y=j/height*2-1;
    for(let i=0;i<width;i++,k+=4){
      const x=i/width*2-1;
      const scallop=.052*Math.sin(8*x+3*y)+.026*Math.cos(15*y-x)+.013*Math.sin(29*x-15*y);
      const d=Math.sqrt(x*x+y*y)+scallop;
      const light=1-.2*y-.18*x+.21*(draw()-.5),a=smooth(.943,.448,d)*smooth(.91,.46,x);
      const noise=draw()-.5;
      b[k]=169*light+22*noise;b[k+1]=184*light+22*noise;b[k+2]=205*light+25*noise;
      b[k+3]=255*a*(.57-.06*y+.18*noise+.091*Math.sin(x*2-y*2));
    }
  }
  c.putImageData(pixels,0,0);
  for(let i=0;i<490;i++){
    const x=(draw()-.5)*w,y=(draw()-.5)*h;
    const r=3+14*draw()**4;
    c.globalAlpha=smooth(.938,.54,Math.hypot(2*x/w,2*y/h))*(.22+.54*draw());
    c.fillStyle='#394255a8';circle(c,x,y,r);
    c.fillStyle='#ffffffbf';circle(c,x+r*.17,y+r*.28,r*.77);
    c.fillStyle='#fffefa';circle(c,x-r*.26,y-r*.39,r*.23);
  }
  c.globalAlpha=1;
}

function glyph(c,kind,progress){
  const points=strokes(kind),limit=Math.floor(progress*(points.length-1));
  if(!limit)return;
  c.beginPath();
  c.moveTo(points[0].x,points[0].y);
  for(let k=1;k<=limit;k++){
    const q=points[k];
    if(q.pen)c.lineTo(q.x,q.y);
    else c.moveTo(q.x,q.y);
  }
  const q=inkTip(kind,.277+.228*progress);
  if(q.pen)c.lineTo(q.x,q.y);
  c.save();
  c.translate(-1,7);
  c.lineWidth=109;c.strokeStyle='#ffffffb8';c.stroke();
  c.translate(1,-11);
  c.lineWidth=96;c.strokeStyle='#39405b83';c.stroke();
  c.translate(0,4);
  c.globalCompositeOperation='destination-out';
  c.lineWidth=76;c.strokeStyle='#000';c.stroke();
  c.restore();
}

function imprint(c,t){
  c.save();
  c.globalAlpha=smooth(.291,.342,t);
  const size=.417+.231*smooth(.324,.42,t);
  c.scale(size,size);
  c.rotate(-.17);
  const paint=c.createLinearGradient(16,-148,-11,154);
  paint.addColorStop(0,'#a81d42');paint.addColorStop(.55,'#ec4868');paint.addColorStop(1,'#b6294e');
  c.fillStyle=paint;c.strokeStyle='#ffced7bf';c.lineWidth=9;
  c.beginPath();c.moveTo(-245,-13);
  c.bezierCurveTo(-110,-56,-105,-169,-1,-102);
  c.bezierCurveTo(80,-165,119,-69,245,-18);
  c.bezierCurveTo(102,19,41,-27,0,-5);c.bezierCurveTo(-84,-39,-129,19,-245,-13);
  c.moveTo(-221,17);c.bezierCurveTo(-87,52,-61,-2,0,30);
  c.bezierCurveTo(70,1,121,47,231,9);
  c.bezierCurveTo(137,173,-119,180,-221,17);
  c.fill();c.stroke();c.clip();
  c.globalCompositeOperation='destination-out';
  c.strokeStyle='#0009';c.lineWidth=3;
  for(let i=0;i<39;i++){
    const x=i*12-225;
    c.beginPath();c.moveTo(x,-140);
    c.quadraticCurveTo(x*.7+14*Math.sin(i*1.3),39,x*1.16,159);c.stroke();
  }
  c.restore();
  const beat=smooth(.335,.626,t);
  if(beat>0&&beat<1){
    c.save();
    c.globalAlpha=smooth(0,.25,beat)*smooth(1,.64,beat);
    c.translate(84+Math.sin(beat*4)*101,-71-202*beat);
    c.rotate(.31-.42*beat);
    const r=1+.136*Math.cos(16*beat);
    c.scale(r,r);
    const ruby=c.createLinearGradient(-16,-57,-7,61);
    ruby.addColorStop(0,'#ffbac0');ruby.addColorStop(.32,'#ff658a');ruby.addColorStop(1,'#b11643');
    c.beginPath();c.moveTo(-1,65);
    c.bezierCurveTo(-146,-23,-42,-113,1,-48);
    c.bezierCurveTo(45,-113,144,-20,-1,65);
    c.fillStyle=ruby;c.fill();c.strokeStyle='#fec6b8';c.lineWidth=5;c.stroke();
    c.fillStyle='#fff3dc';circle(c,-32,-45,10);
    c.restore();
  }
}

function exhale(c,p,t){
  const wind=smooth(.109,.14,t)*smooth(.257,.199,t);
  if(!wind)return;
  c.save();
  const out=[];
  camera(p)(867+p.lookX*21,990+p.lookY*22,523,out);
  const startX=867+(out[0]-867)*p.size,startY=878+(out[1]-878)*p.size;
  for(let i=0;i<9;i++){
    const u=((t-.08)*13+i*.112)%1;
    const x=mix(startX,cx+69,u);
    const y=mix(startY,cy-42,u*u*u)+121*Math.sin(u*Math.PI)+Math.sin(u*4+i*1.3)*74*u;
    const r=45+162*u;
    c.globalAlpha=wind*Math.sin(Math.PI*u)**.64*.5;
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'#fdf8ff');g.addColorStop(1,'#eeeaff00');
    c.fillStyle=g;circle(c,x,y,r);
  }
  c.restore();
}

export function createCondensation(detail){
  const width=detail>512?440:184;
  const dew=surface(width),film=surface(width),mask=surface(width);
  mist(dew);
  const swab=new OffscreenCanvas(80,80);
  const brush=swab.getContext('2d',{willReadFrequently:true});
  const nap=brush.createRadialGradient(40,40,0,40,40,40);
  nap.addColorStop(0,'#000');nap.addColorStop(.56,'#000');
  nap.addColorStop(.76,'#0004');nap.addColorStop(.89,'#0001');nap.addColorStop(1,'#0000');
  brush.fillStyle=nap;brush.fillRect(0,0,80,80);
  const probes=[];
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    if(i*i+j*j<=10)probes.push({x:i*114,y:j*106,cleared:false});
  }
  let last=null,cleared=0,mapper,visible=false,wiped=false;
  function paint(c,p,centerX,centerY,height){
    const unit=height/1468,t=p.frame;
    const wet=smooth(.113,.244,t);
    const size=.045+.955*wet;
    const x=mix(171,cx,Math.sqrt(wet)),y=mix(1243,cy,wet);
    mapper={x:centerX+(cx-867)*unit,y:centerY+(cy-878)*unit,unit};
    visible=wet>.99&&p.item>.1;
    c.save();
    c.setTransform(unit,0,0,unit,centerX-867*unit,centerY-878*unit);
    exhale(c,p,t);
    film.clearRect(-w/2,-h/2,w,h);
    film.drawImage(dew.canvas,-w/2,-h/2,w,h);
    if(p.prop==='kissGlass')imprint(film,t);
    else glyph(film,p.prop,penProgress(t));
    if(wiped){
      film.globalCompositeOperation='destination-out';
      film.drawImage(mask.canvas,-w/2,-h/2,w,h);film.globalCompositeOperation='source-over';
    }
    const filmLeft=1-.92*smooth(.54,.98,cleared/probes.length);
    c.globalAlpha=clamp(p.item)*(.43+.57*wet)*(1-.41*clamp(p.purse))*filmLeft;
    c.drawImage(film.canvas,x-w*size*.5,y-h*size*.5,w*size,h*size);
    c.restore();
  }
  function wipe(px,py,t){
    if(!visible)return;
    const x=(px-mapper.x)/mapper.unit,y=(py-mapper.y)/mapper.unit;
    if(Math.hypot(x/w,y/h)>.47){last=null;return;}
    const a=last&&t-last.t<.21?last:{x,y};
    const dx=x-a.x,dy=y-a.y;
    const dd=dx*dx+dy*dy;
    if(last&&dd<4&&t-last.t<.21)return {same:true};
    // Retain only the previous point and estimated coverage between eraser events.
    const count=Math.max(1,Math.ceil(Math.sqrt(dd)/39)),r=radius*1.17;
    for(let i=1;i<=count;i++){
      const f=i/count;
      mask.drawImage(swab,a.x+dx*f-r,a.y+dy*f-r,r*2,r*2);
    }
    last={x,y,t};wiped=true;
    for(const p of probes)if(!p.cleared){
      const f=dd?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/dd):0;
      if(Math.hypot(p.x-a.x-dx*f,p.y-a.y-dy*f)<radius){
        p.cleared=true;cleared++;
      }
    }
    return {x:x/490,y:y/480,removed:cleared/probes.length};
  }
  return {paint,wipe};
}
