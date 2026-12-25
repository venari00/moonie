import {clamp, CX} from './surface.mjs';
import {grilleMap, grilleLight, lightTile} from './grille.mjs';
import {velvetFinish, softenJoints} from './finish.mjs';

// The orthographic CPU rasterizer works without a GL context. Each vertex stores six floats: screen x and y,
// depth, texture u and v in texels, and diffuse light.
export function createRaster(canvas, texture) {
  // Composite features into the CPU buffers so each frame needs one upload.
  const ctx = canvas.getContext('2d', {alpha:true,willReadFrequently:true});
  const {size, step} = texture;
  let image, depth, layers, pixels, width, height, scale, ox, oy, front, restored;
  const prepared=new WeakSet();
  const unfolded=new WeakMap();
  const kinds = {body:1,ear:2,wing:3,shoulder:4,ribbon:5,crescent:5};
  function resize(w, h) {
    if (w === width && h === height) return;
    width = canvas.width = w;
    height = canvas.height = h;
    image = ctx.createImageData(width, height);
    restored=null;
    pixels = image.data;
    depth = new Float32Array(width * height);
    layers = new Uint8Array(width * height);
  }

  function triangle(v, a, b, c, tex, blush, layer, web, exposure, grid, glint) {
    const x = v[a], y = v[a+1];
    const left = Math.max(0, Math.ceil(Math.min(x, v[b], v[c]))), right = Math.min(width-1, Math.floor(Math.max(x, v[b], v[c])));
    if (right < left) return;
    const top = Math.max(0, Math.ceil(Math.min(y, v[b+1], v[c+1]))), bottom = Math.min(height-1, Math.floor(Math.max(y, v[b+1], v[c+1])));
    if (bottom < top) return;
    const ux = v[b]-x, uy = v[b+1]-y, vx = v[c]-x, vy = v[c+1]-y, det = ux * vy - uy * vx;
    if (Math.abs(det) < .0001) return;
    const du = vy / det, dv = -uy / det, tu = -vx / det, tv = ux / det;
    const z = v[a+2], dz = v[b+2]-z, ez = v[c+2]-z;
    const s = v[a+3], ds = v[b+3]-s, es = v[c+3]-s;
    const t = v[a+4], dt = v[b+4]-t, et = v[c+4]-t;
    const l = v[a+5], dl = v[b+5]-l, el = v[c+5]-l;
    const atlas=web?.uv;
    const startX=atlas?atlas[a]:0, startY=atlas?atlas[a+1]:0;
    const dux=atlas?atlas[b]-startX:0, duy=atlas?atlas[b+1]-startY:0;
    const dvx=atlas?atlas[c]-startX:0, dvy=atlas?atlas[c+1]-startY:0;
    for (let j = top; j <= bottom; ++j) {
      let u = (left-x)*du + (j-y)*tu, f = (left-x)*dv + (j-y)*tv;
      let p = j * width + left;
      for (let i = left; i <= right; ++i, ++p, u += du, f += dv) {
        if (u < -.00001 || f < -.00001 || u+f > 1.00001) continue;
        const d = z + dz*u + ez*f;
        if (d < depth[p]) continue;
        depth[p] = d;
        layers[p] = layer;
        const tx = s + ds*u + es*f, ty = t + dt*u + et*f;
        const ix = tx | 0, iy = ty | 0, fx = tx-ix, fy = ty-iy;
        const k = (iy*size+ix)*4, kk = k + size*4, o = p*4;
        const light = l + dl*u + el*f;
        const w = (1-fy)*light, q = fy*light;
        for (let ch = 0; ch < 3; ++ch) {
          const pair = (tex[k+ch] * (1-fx) + tex[k+ch+4] * fx) * w;
          pixels[o+ch] = pair + (tex[kk+ch] * (1-fx) + tex[kk+ch+4] * fx) * q;
        }
        if(web) {
          const wx=startX+dux*u+dvx*f, wy=startY+duy*u+dvy*f;
          const x0=wx|0,y0=wy|0,hx=wx-x0,hy=wy-y0;
          const ii=(y0*web.stride+x0)*4, jj=ii+web.stride*4;
          const values=web.values;
          for(let ch=0;ch<3;ch++){
            const top=values[ii+ch]*(1-hx)+values[ii+ch+4]*hx;
            const lower=values[jj+ch]*(1-hx)+values[jj+ch+4]*hx;
            const open=light*(top+(lower-top)*hy);
            pixels[o+ch]+=(open-pixels[o+ch])*exposure;
          }
        }
        if (blush > 0) {
          const dx = (Math.abs(tx/step-867)-345)/142, dy=(ty/step-1017)/91;
          const warmth=blush * Math.max(0,1-dx*dx-dy*dy)**2;
          if(warmth>0){
            pixels[o] += (255-pixels[o])*.53*warmth;
            pixels[o+1] += (pixels[o]+35)*.14*warmth;
            pixels[o+2] += (pixels[o]+36)*.18*warmth;
          }
        }
        if(grid){
          const ia=a/3, ib=b/3, ic=c/3, wa=1-u-f;
          lightTile(pixels,o,grid[ia]*wa+grid[ib]*u+grid[ic]*f,
            grid[ia+1]*wa+grid[ib+1]*u+grid[ic+1]*f,glint,light);
        }
        pixels[o+3] = 255;
      }
    }
  }

  function render(parts, unit, centerX, centerY, joy, outside=0,pose) {
    const glint=pose && grilleLight(pose,unit);
    restored=null;
    depth.fill(-Infinity);
    layers.fill(0);
    pixels.fill(0);
    scale = unit;
    // Offset the drawing, not the window, when a wing reaches past the work area.
    let max = -Infinity, left = Infinity, min = Infinity, bottom = -Infinity;
    for (const {vertices:v} of parts) {
      for (let i = 0; i < v.length; i+=6) {
        left = Math.min(left, v[i]); max = Math.max(max, v[i]);
        min = Math.min(min, v[i+1]); bottom = Math.max(bottom,v[i+1]);
      }
    }
    ox = Math.min(centerX - CX * unit, width - Math.max(3,unit*128) - max * unit)+outside*unit*2680;
    oy = clamp(centerY - 878 * unit, 2 - min * unit, height - 2 - bottom * unit);
    for (const {material,vertices:v,faces,rest,name,side,exposed} of parts) {
      if(!prepared.has(v)){
        for(let j=0;j<rest.length;++j) {
          v[j*6+3]=rest[j].s*step-.5;
          v[j*6+4]=rest[j].t*step-.5;
        }
        if(name==='wing'){
          const {left,right,w,h}=texture.web;
          const uv=new Float32Array(v.length);
          for(let j=0;j<rest.length;j++){
            uv[j*6]=rest[j].u*(w-1.01);
            uv[j*6+1]=rest[j].v*(h-1.01);
          }
          unfolded.set(v,{uv,values:side<0?left:right,stride:w});
        }
        prepared.add(v);
      }
      for (let i = 0; i < v.length; i+=6) {
        v[i] = v[i] * unit + ox - .5;
        v[i+1] = v[i+1] * unit + oy - .5;
      }
      const tex = texture[material], layer = name==='wing'&&side>0?6:kinds[name];
      const web=exposed>.003?unfolded.get(v):null;
      const grid=glint && grilleMap(rest,name);
      for (let i = 0; i < faces.length; i+=3) triangle(v, faces[i]*6, faces[i+1]*6, faces[i+2]*6, tex, material==='fur'?joy:0, layer,web,exposed,grid,glint);
    }
    // Shade only the projected pose, including the far shoulder. The rest of the canvas is transparent flight
    // space.
    const bounds={left:Math.floor(left*unit+ox-1),right:Math.ceil(max*unit+ox),
      top:Math.floor(min*unit+oy-1),bottom:Math.ceil(bottom*unit+oy)};
    softenJoints(pixels,layers,width,height,scale,bounds);
    velvetFinish(pixels,depth,width,height,scale,bounds);
    ctx.putImageData(image, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
  }
  function overlappingWings(coverL,coverR) {
    if (!front || front.width!==width || front.height!==height) front = ctx.createImageData(width,height);
    front.data.set(pixels);
    for(let i=0;i<layers.length;i++) {
      const layer=layers[i];
      if(layer!==3&&layer!==6){front.data[i*4+3]=0;continue;}
      const reach=layer===3?coverL:coverR;
      const edge=clamp((depth[i]-380)*.005);
      front.data[i*4+3]*=clamp((reach-.228+.061*edge)*18);
    }
    // putImageData would erase the transparent portion of the face.
    const mask=foreground();
    mask.putImageData(front,0,0);
    ctx.save();ctx.resetTransform();ctx.drawImage(mask.canvas,0,0);ctx.restore();
  }
  let overlay;
  function foreground() {
    if(!overlay||overlay.canvas.width!==width||overlay.canvas.height!==height)
      overlay=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true});
    return overlay;
  }
  function snapshot(cx,cy,body){
    const x=Math.max(0,Math.floor(cx-body*.58)), y=Math.max(0,Math.floor(cy-body*.57));
    const w=Math.min(width-x,Math.ceil(body*1.16)),h=Math.min(height-y,Math.ceil(body*1.14));
    return {x,y,scale,ox,oy,image:ctx.getImageData(x,y,w,h)};
  }
  function restore(still) {
    const {x,y,image}=still;
    if(!restored){ctx.resetTransform();ctx.clearRect(0,0,width,height);}
    ctx.putImageData(image,x,y);
    ctx.setTransform(still.scale,0,0,still.scale,still.ox,still.oy);
    restored=still;
  }
  function hits(x, y) {
    if(restored){
      const col=Math.floor(x*width)-restored.x,row=Math.floor(y*height)-restored.y;
      const {data,width:w,height:h}=restored.image;
      return col>=0&&row>=0&&col<w&&row<h&&data[4*(row*w+col)+3]>40;
    }
    return !!pixels && x>=0 && y>=0 && x<1 && y<1 &&
      pixels[4 * ((y * height | 0) * width + (x * width | 0)) + 3] > 40;
  }
  return {ctx, resize, render, overlappingWings, hits, snapshot, restore};
}
