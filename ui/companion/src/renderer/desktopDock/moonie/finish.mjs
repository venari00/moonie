// Measure contact depth in model units so the threshold stays the same at 100% and 200% Windows scaling.
export function velvetFinish(pixels, depth, width, height, unit, bounds) {
  const reach=Math.max(1,Math.round(unit*23));
  const step=Math.max(1,Math.round(reach*.46));
  const far=reach*width+step;
  const near=step*width+Math.floor(step*.6);
  const fibres=Math.min(6,Math.floor(unit*9));
  const taps=[];
  // Two samples cover the shadow at dock resolution; use a larger penumbra when inspecting the model up close.
  if(reach>5) {
    for(let j=0;j<13;j++){
      const a=j/12;
      const dx=Math.round(step*(.56+Math.cos(2.4*j)*.43));
      const dy=Math.round(reach*a);
      taps.push({offset:width*dy+dx,weight:(1-a*.76)*.043});
    }
  }
  const left=Math.max(1,bounds.left), right=Math.min(width-1,bounds.right);
  const bottom=Math.min(height-1,bounds.bottom);
  for (let y=Math.max(1,bounds.top);y<bottom;y++) {
    for (let x=left,i=y*width+x;x<right;x++,i++) {
      const z=depth[i];
      if(z===-Infinity) continue;
      const k=i*4;
      if(y>reach && x>step) {
        const a=Math.max(0,Math.min(1,(depth[i-near]-z-88)*.01));
        const b=Math.max(0,Math.min(1,(depth[i-far]-z-133)*.006));
        let shade=1-.24*a-.17*b;
        if(taps.length){
          shade=1;
          for(const tap of taps){
            const amount=depth[i-tap.offset]-z-74;
            if(amount>0)shade-=tap.weight*Math.min(1,amount*.009);
          }
        }
        if(shade<1){
          pixels[k]*=shade; pixels[k+1]*=shade; pixels[k+2]*=shade;
        }
      }
      if(pixels[k]<60 || fibres<1) continue;
      const dx=Number(depth[i+1]===-Infinity)-Number(depth[i-1]===-Infinity);
      const dy=Number(depth[i+width]===-Infinity)-Number(depth[i-width]===-Infinity);
      if(!(dx||dy))continue;
      // Derive fibre length from the texture rather than time so a held silhouette stays still.
      const n=pixels[k]*67+pixels[k+1]*17+pixels[k+2]*3;
      const length=1+(n%fibres);
      for(let j=1;j<=length;j++){
        const tx=x+dx*j,ty=y+dy*j;
        if(tx<0||tx>=width||ty<0||ty>=height)break;
        const index=ty*width+tx;
        if(depth[index]!==-Infinity)break;
        const dest=index*4, alpha=103*(1-j/(length+1));
        if(pixels[dest+3]>=alpha)continue;
        pixels[dest]=pixels[k]+23; pixels[dest+1]=pixels[k+1]+16;
        pixels[dest+2]=pixels[k+2]+16; pixels[dest+3]=alpha;
      }
    }
  }
}

// Blend only where pile meets pile. Preserve the edges of glass, satin and the silhouette.
export function softenJoints(pixels, layers, width, height, unit, bounds) {
  const radius=Math.max(1,Math.min(14,Math.round(unit*17)));
  function seam(left, step) {
    const a=layers[left], b=layers[left+step];
    if(!a || !b || a===b || a===5 || b===5) return;
    const opposite=left+step;
    for(let j=0;j<radius;j++) {
      const i=left-j*step, k=opposite+j*step;
      if(layers[i]!==a || layers[k]!==b) break;
      const amount=(1-j/radius);
      const mix=.465*amount*amount;
      const shade=1-(a===4||b===4?.056:.094)*amount;
      for(let c=0;c<3;c++) {
        const x=pixels[i*4+c], y=pixels[k*4+c];
        pixels[i*4+c]=(x+(y-x)*mix)*shade;
        pixels[k*4+c]=(y+(x-y)*mix)*shade;
      }
    }
  }
  const left=Math.max(radius,bounds.left), right=Math.min(width-radius,bounds.right);
  const bottom=Math.min(height-radius,bounds.bottom);
  for(let y=Math.max(radius,bounds.top);y<bottom;++y) {
    for(let x=left,i=y*width+x;x<right;x++,i++) {
      const layer=layers[i];
      if(!layer||layer===5)continue;
      if(layer!==layers[i+1])seam(i,1);
      if(layer!==layers[i+width])seam(i,width);
    }
  }
}
