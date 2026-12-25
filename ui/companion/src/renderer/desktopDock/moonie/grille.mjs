import {CX, clamp, smooth} from './surface.mjs';

// Keep material coordinates fixed to each piece. Space tiles by arc length around the body rings; apply relief
// in local coordinates on flatter panels.
const maps=new WeakMap();
export function grilleMap(rest,name){
  let map=maps.get(rest);
  if(map)return map;
  map=new Float32Array(rest.length*2);
  for(let i=0;i<rest.length;i++){
    const {x,y,z,u}=rest[i];
    let across=x-CX, down=y;
    if(name==='body'){
      const latitude=Math.asin(clamp((y-1020)/595,-1,1));
      across=(u-.5)*3.6*(372+168*Math.cos(latitude));
      down=1020+590*latitude+.26*(z-514);
    }else if(name==='wing'){
      across+=Math.sign(across)*.43*(418-z);
      down+=.18*(z-330);
    }else{
      down+=.22*z;
    }
    map[i*2]=across/86;
    map[i*2+1]=down/86;
  }
  maps.set(rest,map);
  return map;
}

// The lattice moves at a fixed speed even in silence. RMS changes its reflection, not its speed or spacing.
export function grilleLight(pose,scale){
  if(pose.scan==null || pose.rec<=.002)return null;
  const phase=pose.scan/2.4;
  const front=24-30*(phase-Math.floor(phase));
  const exposure=clamp(pose.rec)*(.83+.17*clamp(pose.voice));
  // One lighting calculation per ring, independent of pixel density.
  const rows=new Float32Array(26);
  for(let i=0;i<rows.length;i++){
    const d=i+.5-front;
    const shine=.33*smooth(2.6,0,Math.abs(d))+.13*smooth(-1,1,d)*smooth(6,1,d);
    rows[i]=exposure*(.22+shine);
  }
  return {rows,edge:Math.min(14,86*scale)};
}

export function lightTile(pixels,k,u,v,light,shade){
  const dx=Math.abs(u-Math.floor(u)-.5), dy=Math.abs(v-Math.floor(v)-.5);
  const cell=clamp(.5+(.382-dx)*light.edge)*clamp(.5+(.382-dy)*light.edge);
  const amount=cell*light.rows[clamp(Math.floor(v),0,light.rows.length-1)];
  const silver=(204-47*dy+17*dx)*clamp(shade,.55,1.1);
  pixels[k]+=(silver-5-pixels[k])*amount;
  pixels[k+1]+=(silver+1-pixels[k+1])*amount;
  pixels[k+2]+=(silver+9-pixels[k+2])*amount;
}
