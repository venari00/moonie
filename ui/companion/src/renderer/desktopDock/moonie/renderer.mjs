import {camera} from './surface.mjs';
import {velvet} from './velvet.mjs';
import {plush} from './plush.mjs';
import {createRaster} from './raster.mjs';
import {orbit} from './night.mjs';
import {microphone} from './listening.mjs';
import {features} from './face.mjs';
import {accessories, pencil} from './accessories.mjs';
import {items, foreground} from './items.mjs';
import {onGlass} from './doodles.mjs';
import {createCondensation} from './condensation.mjs';

export const REST = Object.freeze({
  turn:0, nod:0, lean:0, roll:0, breath:0, squash:0, lift:0, shift:0, size:1,
  earL:0, earR:0, left:0, right:0, tipL:0, tipR:0, strokeL:0, strokeR:0, dragL:0, dragR:0,
  coverL:0, coverR:0, fold:0, reach:0, reachR:0, purse:0, trace:0, bow:0, glint:-1,
  item:0, invert:0, outside:0, roam:0, mic:0, rec:0, voice:0, think:0, chime:0, moons:0, orbit:0,
  glasses:0, adjust:0, hat:0, calculator:0, notebook:0, write:0, scarf:0, wave:0,
  blink:0, wink:0, joy:0, alert:0, worry:0, please:0, shimmer:0, lookX:0, lookY:0, mouth:0, round:0
});

const url = new URL('./moonbat.png',import.meta.url).href;
export async function createMoonieRenderer(canvas, detail=512) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  await image.decode();
  const parts = plush(detail<=512), raster = createRaster(canvas, velvet(image, detail));
  // A neutral breath moves the crown less than one logical pixel. Cache the cropped renders of those poses.
  const breaths=new Map();
  let mist;
  let displayed,layout='',eyelid;
  function draw(pose, width, height, centerX, centerY, bodyHeight, resting=false) {
    raster.resize(width,height);
    if(mist&&(!onGlass(pose.prop)||pose.item<.002))mist=null;
    if(resting){
      const key=[width,height,centerX,centerY,bodyHeight,pose.roll.toFixed(2),pose.turn.toFixed(2),
        pose.squash.toFixed(2),pose.lookX.toFixed(1),pose.lookY.toFixed(1),pose.size.toFixed(2)].join(',');
      if(key!==layout){breaths.clear();displayed=null;layout=key;}
      const sleeping=pose.squash>.08;
      const index=Math.max(0,Math.min(7,Math.round(pose.breath*(sleeping?368:700))));
      let cached=breaths.get(index);
      // For a quiet blink, reuse the body and camera and redraw only the moving features.
      if(cached===displayed&&cached&&Math.abs(eyelid-pose.blink)<.024)return;
      if(!cached){
        const project=body(pose,centerX,centerY,bodyHeight);
        cached={project,still:raster.snapshot(centerX,centerY,bodyHeight)};
        breaths.set(index,cached);
      }else{
        raster.restore(cached.still);
      }
      features(raster.ctx,cached.project,pose,image);
      displayed=cached;eyelid=pose.blink;
      return;
    }
    displayed=null;
    render(pose,centerX,centerY,bodyHeight);
  }
  function body(pose,centerX,centerY,bodyHeight) {
    const project = camera(pose);
    for (const part of parts) part.pose(pose, project);
    raster.render(parts, pose.size * bodyHeight / 1468, centerX, centerY, pose.joy,pose.outside,pose);
    return project;
  }
  function render(pose,centerX,centerY,bodyHeight){
    const project=body(pose,centerX,centerY,bodyHeight);
    features(raster.ctx, project, pose, image);
    accessories(raster.ctx,project,pose);
    if (pose.item>.002) items(raster.ctx,project,pose,image);
    if(onGlass(pose.prop)&&pose.item>.002){
      mist??=createCondensation(detail);
      mist.paint(raster.ctx,pose,centerX,centerY,bodyHeight);
    }
    if (pose.coverL>.167 || pose.coverR>.167 || pose.trace>.167)
      raster.overlappingWings(Math.max(pose.coverL,pose.trace),pose.coverR);
    if (pose.mic>.002) microphone(raster.ctx,project,pose);
    if (pose.notebook>.001) pencil(raster.ctx,project,pose);
    if (pose.item>.002) foreground(raster.ctx,project,pose);
    if (pose.moons>.003) orbit(raster.ctx,project,pose);
  }
  // The mist never contributes to the depth buffer or the hit silhouette.
  return {draw, hits:raster.hits, wipe:(x,y,t)=>mist?.wipe(x*canvas.width,y*canvas.height,t)};
}
