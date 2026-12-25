'use strict';
function dockBounds(area){
 // Windows reports the work area in logical pixels; do not apply DPI scaling twice.
 const preferred=Math.max(560,Math.min(680,Math.round(area.width*.34)));
 const width=Math.max(1,Math.min(preferred,area.width-24)),height=120;
 return {x:area.x+area.width-width-12,y:Math.max(area.y,area.y+area.height-height-12),width,height};
}
function keepOnTop(window){if(window&&!window.isDestroyed())window.setAlwaysOnTop(true,'screen-saver');}
module.exports={dockBounds,keepOnTop};
