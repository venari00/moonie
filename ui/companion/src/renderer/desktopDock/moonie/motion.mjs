import {REST} from './renderer.mjs';
import {clamp} from './surface.mjs';

const dynamics = {
  blink:[72,.94], wink:[61,.91], lookX:[38,.91], lookY:[40,.95],
  round:[29,.96], mouth:[47,.91], alert:[26,.85], joy:[15,.87],
  squash:[29,.72], lift:[23,.8], roll:[17,.79], shift:[15,.89], lean:[20,.83], nod:[19,.76],
  earL:[20,.53], earR:[18,.52], bow:[19,.5], glint:[23,.92],
  left:[20,.75], right:[21,.76], tipL:[22,.64], tipR:[23,.65],
  strokeL:[28,.64], strokeR:[28,.65], dragL:[29,.61], dragR:[30,.61],
  coverL:[19,.84], coverR:[18,.86], trace:[35,.95], write:[39,.8], wave:[22,.7], glasses:[22,.93],
  moons:[21,.91],orbit:[33,.97],mic:[18,.89],rec:[34,.95],voice:[28,.92],think:[20,.89],chime:[36,.98],
  size:[27,1], breath:[19,1], item:[24,.97], invert:[11,.86], outside:[12,1], roam:[14,.92]
};
const keys=Object.keys(REST);
const rollIndex=keys.indexOf('roll');
const spring=keys.map(key=>dynamics[key]||[16,.85]);
const delayed={tipL:'left',tipR:'right',dragL:'strokeL',dragR:'strokeR'};
const limits={
  blink:[0,1],wink:[0,1],left:[-.11,1.09],right:[-.11,1.09],tipL:[-.12,1.1],tipR:[-.12,1.1],
  strokeL:[-1,1],strokeR:[-1,1],coverL:[0,1],coverR:[0,1],earL:[-.41,.84],earR:[-.41,.84],
  roll:[-.29,.29],turn:[-.29,.29],nod:[-.24,.28],squash:[-.12,.19],bow:[-.25,.25],
  lookX:[-1,1],lookY:[-1,1],joy:[0,1],alert:[-1,1],mouth:[0,1],round:[0,1]
};

// Keep joint velocity when a gesture, track or interruption changes the target.
export function createMotion() {
  const pose={...REST}, velocity=new Float64Array(keys.length);
  function advance(target, dt, instant=false) {
    const parts=Math.max(1,Math.ceil(dt*144)), h=dt/parts;
    for (let sub=0;sub<parts;sub++) {
      for(let i=0;i<keys.length;i++) {
        const key=keys[i], parent=delayed[key];
        let aim=parent ? pose[parent] : target[key];
        if(key==='bow')aim+=pose.earL*.079-velocity[rollIndex]*.024;
        const limit=limits[key];
        if(limit)aim=clamp(aim,limit[0],limit[1]);
        if(instant){velocity[i]=0;pose[key]=aim;continue;}
        const [frequency,damping]=spring[i], delta=aim-pose[key];
        if(Math.abs(delta)<.000001&&Math.abs(velocity[i])<.00001){pose[key]=aim;velocity[i]=0;continue;}
        velocity[i]+=h*frequency*(frequency*delta-2*damping*velocity[i]);
        pose[key]+=h*velocity[i];
      }
    }
    // Use elapsed recording time directly; it is not a spring target.
    pose.scan=target.scan;
    return pose;
  }
  return {advance, pose};
}
