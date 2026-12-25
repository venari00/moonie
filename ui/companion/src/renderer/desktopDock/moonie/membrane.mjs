import {mix, smooth} from './surface.mjs';

// Light the exposed wing in its own coordinates so the folded texture does not stretch across the downstroke.
const bell=x=>1/(1+x*x);
const fingerLight=dx=>46*bell((dx+.011)*34)-45*bell((dx-.032)*35);

// Share centre lines between lighting and relief as the three padded fingers spread.
export function fingers(v){
  const arc=Math.sin(Math.PI*v);
  return [mix(.389,4/14,v)-.068*arc,mix(.417,8/14,v)-.014*arc,mix(.449,12/14,v)+.078*arc];
}
export function relief(u,v){
  const [a,b,c]=fingers(v);
  const delta=Math.min(Math.abs(u-a),Math.abs(u-b),Math.abs(u-c));
  return 24*bell(delta*26)*smooth(.03,.31,v)+20*bell((v-.078)*14);
}

// Reuse the same chest texture on both wings. Match the bow's upper-left lighting.
export function weave(size,nap){
  const w=Math.round(size*.53),h=Math.round(size*.31);
  const left=new Uint8ClampedArray(w*h*4),right=new Uint8ClampedArray(w*h*4);
  for(let j=0;j<h;j++){
    const v=j/(h-1);
    const [a,b,c]=fingers(v);
    const arc=Math.sin(Math.PI*v), strength=smooth(.115,.28,v)*smooth(1.08,.71,v);
    for(let i=0;i<w;i++){
      const u=i/(w-1);
      const leading=v*(.6+.4*smooth(.02,.31,u));
      const band=bell((leading-.061)*14);
      const welting=bell((leading-.015)*31);
      const fold=bell((leading-.205)*28);
      const hem=bell((v-.954)*17);
      const rim=bell((v-1.015)*44);
      const throat=smooth(.65,1,u);
      const fingersLight=(fingerLight(u-a)+fingerLight(u-b)+fingerLight(u-c))*strength;
      const radial=Math.sqrt(Math.max(0,1-4*(v-.5)*(v-.5)));
      const grain=nap.tile[nap.index(795*u+41*arc-50*v,414*v+u*u*156)]*1.08;
      const light=128+radial*17+19*(1-u)-26*v-26*throat+fingersLight+
        52*band+22*welting-53*fold-13*hem-15*rim;
      const k=4*(j*w+i);
      const warm=light+grain, cool=light*.696+grain*.84+band*21+welting*21;
      for(let side=0;side<2;side++){
        const data=side?right:left, pigment=side?cool:warm;
        const rose=Math.max(5,.247*pigment-12)+Math.max(0,pigment-152)*.71;
        data[k]=pigment;
        data[k+1]=rose+grain*.21;
        data[k+2]=rose+pigment*.113+grain*.19;
        data[k+3]=255;
      }
    }
  }
  return {left,right,w,h};
}
