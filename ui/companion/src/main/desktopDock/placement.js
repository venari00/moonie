'use strict';
const {dockBounds}=require('../desktopDockLayout');
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

// The mark is 32 DIP wide with 7 DIP on each side. Its centre is 23 DIP left of the anchor.
const SEAT=46;
// The canvas extends 113 DIP left of centre and 35 DIP right. The frame mirrors but the drawing does not, so
// the left side needs up to 78 DIP beyond the 12 DIP wing margin.
const REACH=78;
// With the lyrics below the player, allow for a 410 DIP tile starting 107 DIP above the anchor and a 19 DIP
// margin.
const CARD=570,DROP=322;
// The ears extend above the mark, whose centre is 62 DIP above the anchor.
const EAR=98;
// Switch sides only when the other side has enough extra space to prevent flicker near the midpoint.
const SLACK=48;

// Anchor the rail at its bottom-right corner in Windows logical pixels. Panels change sides when they would
// clip; the anchor stays put. Reuse the last horizontal and vertical sides from prior until they clip again.
// Reserve 12 DIP beside the rail for the wing.
function placement(area,settings,media,retaining=false,carry=false,_player=false,anchor=null,prior=null,seam=null){
  const rail=dockBounds(area);
  const right=area.x+area.width,floor=area.y+area.height;
  const free=!!settings.companion&&!!anchor&&Number.isFinite(anchor.x)&&Number.isFinite(anchor.y);
  const room=free?Math.max(0,area.width-rail.width):right-rail.x-rail.width;
  const gutter=settings.companion?Math.min(12,Math.max(0,room)):0;
  const width=rail.width+gutter;
  // Use the same bounds for all three views. Windows can briefly show the old backing store after a
  // transparent window resizes.
  const card=media&&(settings.companion?settings.lyrics:retaining||settings.widget);
  const comments=settings.companion&&settings.asides&&settings.sassiness>=12;
  const base=media&&comments?256:settings.companion?154:rail.height;
  const wanted=card?CARD:base;
  if(!free){
    const x=rail.x+rail.width,bottom=Math.min(floor,rail.y+rail.height);
    const height=Math.min(wanted,Math.max(1,bottom-area.y));
    const left=x-rail.width,frameWidth=Math.max(1,Math.min(right,left+width)-left);
    return {
      bounds:{x:left,y:bottom-height,width:frameWidth,height},
      anchor:{x,y:bottom},side:'left',drop:!!prior?.drop,
      layout:{gutter,height,width:frameWidth,railWidth:frameWidth-gutter,homeHeight:height,carry:!!carry,
        workWidth:area.width,workHeight:area.height,side:'left',lead:0,below:0}
    };
  }

  // Clamp the seat and wing on release, not while the pointer crosses between monitors.
  const minX=area.x+(carry&&seam?.left?0:SEAT+gutter);
  const maxX=right+(carry&&seam?.right?SEAT:-gutter);
  const x=Math.round(clamp(anchor.x,Math.min(minX,maxX),maxX));
  const fits={left:x+gutter-area.x,right:right-(x-SEAT-gutter)};
  const short=s=>Math.max(0,width-fits[s]);
  let side=prior?.side==='right'?'right':'left';
  const other=side==='left'?'right':'left';
  if(short(side)>0&&(short(other)===0||short(other)+SLACK<short(side)))side=other;
  // If neither side fits, narrow the rail instead of moving the anchor.
  let left,frameWidth,lead=0;
  if(side==='left'){
    left=Math.max(area.x,x-rail.width);
    frameWidth=x+gutter-left;
  }else{
    // At a shared edge, match the previous frame's seat offset with transparent space on the left. Keep the
    // interactive rail on the pointer's display.
    lead=seam?.left?seam.left-SEAT:Math.max(0,Math.min(gutter+REACH,x-SEAT-area.x));
    left=x-SEAT-lead;
    frameWidth=Math.min(lead+rail.width,right-left);
  }
  const railWidth=frameWidth-(side==='left'?gutter:lead);

  const y=Math.round(clamp(anchor.y,Math.min(floor,area.y+EAR),floor));
  const above=y-area.y,under=floor-y;
  const top=Math.min(wanted,above);
  const raised=railWidth+gutter<=455;
  const edge=Math.min(above,raised?136:107);
  let drop=!!prior?.drop,below=0,homeHeight=top;
  if(card){
    // On a short display, fit the card to the larger side without moving the seat.
    const needed=DROP+107-edge;
    const lack=down=>Math.max(0,down?needed-under:CARD-above);
    if(lack(drop)>0&&(lack(!drop)===0||lack(!drop)+SLACK<lack(drop)))drop=!drop;
    if(!under)drop=false;
    if(drop){
      below=Math.min(needed,under);
      homeHeight=below+edge-19+(raised?136:34);
    }
  }
  const height=top+below;
  return {
    bounds:{x:left,y:y-top,width:frameWidth,height},
    anchor:{x,y},side,drop,
    layout:{gutter,height,width:frameWidth,railWidth,homeHeight,carry:!!carry,
      workWidth:area.width,workHeight:area.height,side,lead,below}
  };
}
module.exports={placement,SEAT};
