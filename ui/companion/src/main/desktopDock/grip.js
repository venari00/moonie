'use strict';
// A left press within the drag threshold is a click. Beyond it, the native host moves the dock from the
// Windows cursor position; suppress the following click. Right-click never drags. The UI uses pointer deltas
// only for the wings.
function createGrip(mark,send,fly){
 let held=null,settling=0,suppress=false,frame=0;
 const step=()=>{frame=0;if(held?.moved)send('carry','move');};
 function settle(){
  if(settling)clearTimeout(settling);
  settling=0;
  fly(null);
 }
 function commit(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;
  send('carry','move');
  send('carry',false);
 }
 // On capture loss, keep the last drawn position. Pass false to let the landing animation finish.
 function cancel(stop=true){
  if(!held&&!(stop&&settling))return false;
  const moved=held?.moved||!!settling;
  const id=held?.id,carrying=!!held?.moved,pressed=!!held&&!carrying;
  held=null;
  if(carrying)commit();
  else if(pressed)send('carry','drop');
  if(moved){suppress=true;if(stop||!settling)settle();}
  if(id!=null&&mark.hasPointerCapture(id))mark.releasePointerCapture(id);
  return moved;
 }
 function down(e,allowed,animate=true){
  suppress=false;
  if(!allowed||e.button!==0||!e.isPrimary)return;
  if(settling)settle();
  // Fingers and pens wobble more than a mouse during an ordinary tap.
  const slop=e.pointerType==='touch'||e.pointerType==='pen'?12:7;
  held={id:e.pointerId,x:e.screenX,y:e.screenY,moved:false,animate:!!animate,slop};
  mark.setPointerCapture(e.pointerId);
  // Start tracking at pointer-down so a fast drag includes the distance before it crossed the threshold.
  send('carry','grab');
 }
 function move(e){
  if(!held||held.id!==e.pointerId)return;
  const x=e.screenX-held.x,y=e.screenY-held.y;
  if(!held.moved){
   if(Math.hypot(x,y)<held.slop)return;
   held.moved=suppress=true;
   send('carry',true);
  }
  if(!frame)frame=requestAnimationFrame(step);
  if(held.animate)fly({x,y});
 }
 function up(e){
  if(!held||held.id!==e.pointerId)return false;
  const {moved,animate}=held;
  held=null;
  if(!moved){send('carry','drop');return false;}
  commit();
  const delay=animate?fly({release:true}):0;
  if(delay)settling=setTimeout(settle,Math.min(940,Math.max(20,delay)));
  else fly(null);
  return true;
 }
 function swallow(e){
  if(!suppress)return false;
  suppress=false;e.preventDefault();e.stopImmediatePropagation();return true;
 }
 document.addEventListener('pointermove',move,true);
 return {down,up,cancel,swallow,owns:id=>held?.id===id};
}
module.exports=createGrip;
