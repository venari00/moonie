import {clamp, mix, smooth} from './surface.mjs';
import {weave} from './membrane.mjs';

// Interpolate lighting independently of the nap under moving parts. Stretching one texel across a row produces
// stripes when the wing lifts. Each row gives height followed by samples from left to right.
const LIGHT = [
  [419, 248,246,244,241,240,240,236],
  [445, 242,226,216,211,206,202,198],
  [502, 219,192,183,178,174,172,170],
  [620, 207,177,158,142,148,151,154],
  [746, 211,166,144,125,117,116,149],
  [873, 214,165,135,111,100, 89,156],
  [1000,210,161,139,108,103, 88,137],
  [1130,194,159,134,107, 99, 85,115],
  [1250,166,143,132,108, 93, 73, 91],
  [1320,145,133,128,110, 80, 60, 83],
  [1370,129,118,119,105, 70, 52, 76],
  [1420,112,101,104, 97, 60, 50, 68],
  [1500, 81, 72, 76, 75, 54, 48, 57],
  [1615, 48, 46, 48, 52, 45, 47, 46]
];

function lighting(x,y) {
  let j=1;
  while(j<LIGHT.length-1 && y>LIGHT[j][0]) ++j;
  const a=LIGHT[j-1], b=LIGHT[j];
  const k=1+clamp((x-310)/1114)*5.9999, i=k|0;
  return mix(mix(a[i],a[i+1],k-i),mix(b[i],b[i+1],k-i),clamp((y-a[0])/(b[0]-a[0])));
}

// Sample the low-frequency light at texel centres to separate it from the pile. Nearest-neighbour subtraction
// leaves visible outlines.
function isolateNap(photo,size,step,avg,low) {
  const x0=Math.round(713*step), y0=Math.round(1101*step);
  const w=Math.round(300*step),h=Math.round(166*step);
  const tile=new Float32Array(3*w*h);
  for(let j=0;j<h;j++){
    const y=(y0+j+.5)*low/size-.5, v=y|0;
    for(let i=0;i<w;i++){
      const x=(x0+i+.5)*low/size-.5, u=x|0;
      const photoAt=4*((y0+j)*size+x0+i);
      const a=4*(v*low+u),b=a+4*low;
      for(let c=0;c<3;c++){
        const light=mix(mix(avg[a+c],avg[a+4+c],x-u),mix(avg[b+c],avg[b+4+c],x-u),y-v);
        tile[3*(j*w+i)+c]=photo[photoAt+c]-light;
      }
    }
  }
  // Tile the nap diagonally so its direction stays continuous under the ribbon.
  const mirror=(a,n)=>{const i=Math.abs(a|0)%(2*n);return i<n?i:2*n-1-i;};
  function index(x,y) {
    return 3*(mirror((y+.156*x)*step,h)*w+mirror((x-.156*y)*step,w));
  }
  return {index,tile};
}

// Do not interpolate UVs between the ears. Keep the lining continuous behind the moving ribbon.
function lining(photo,size) {
  const ear=photo.slice(), step=size/1734;
  for(let j=Math.floor(332*step);j<780*step;j++) {
    for(let i=Math.floor(330*step);i<760*step;i++) {
      const x=i/step,y=j/step;
      const coverage=Math.max(smooth(340,368,x)*smooth(450,498,y),
        smooth(500,562,x)*smooth(319,364,y));
      if (!coverage) continue;
      const dst=4*(j*size+i), src=4*(j*size+size-1-i);
      for(let c=0;c<3;c++) {
        const bright=c===0?1.22:1.28;
        ear[dst+c]=mix(photo[dst+c],photo[src+c]*bright+5,coverage);
      }
    }
  }
  return ear;
}

export function velvet(image, size) {
  const surface = new OffscreenCanvas(size, size);
  const ctx = surface.getContext('2d', {willReadFrequently:true});
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, size, size);
  const photo = ctx.getImageData(0, 0, size, size).data;
  const fur = photo.slice(), step = size / 1734;
  const low = 50, soft = new OffscreenCanvas(low, low).getContext('2d', {willReadFrequently:true});
  soft.imageSmoothingQuality = 'high';
  soft.drawImage(surface, 0, 0, low, low);
  const avg = soft.getImageData(0, 0, low, low).data;
  const nap = isolateNap(photo,size,step,avg,low);
  for (let j = Math.floor(405 * step); j < 1560 * step; ++j) {
    const y = j / step;
    for (let i = Math.floor(265 * step); i < 1470 * step; ++i) {
      const x = i / step, dx = Math.abs(x - 867);
      const eyes = smooth(1.8, .68, ((dx - 256) / 191) ** 2 + ((y - 896) / 159) ** 2);
      const smile = smooth(1.44, .62, ((x - 867) / 171) ** 2 + ((y - 993) / 112) ** 2);
      const arms = smooth(884, 974, y) * smooth(1558, 1506, y)
        * smooth(Math.max(94,281 - (y - 930) * .46), Math.max(234,405 - (y - 930) * .50), dx);
      const ribbon = smooth(931, 845, x) * smooth(852, 766, y);
      const ear = smooth(498, 422, y) + smooth(842, 728, y) * smooth(78, 179, dx);
      const rim = smooth(421,515,dx) * smooth(1057,875,y);
      const blend = Math.max(eyes, smile, arms, ribbon, rim, clamp(ear));
      if (blend === 0) continue;
      const index = 4 * (j * size + i);
      const source = nap.index(x,y);
      const value = lighting(x,y);
      const sheen = Math.max(0,value-174) * .84;
      const rose = Math.max(4,value * .21 - 10) + sheen;
      for(let c=0;c<3;c++) {
        const pigment=c===0?value:c===1?rose:rose+value*.066;
        fur[index+c]=mix(photo[index+c],pigment+nap.tile[source+c]*1.07,blend);
      }
    }
  }
  return {size,step,photo,fur,ear:lining(photo,size),web:weave(size,nap)};
}
