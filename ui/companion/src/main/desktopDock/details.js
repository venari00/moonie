'use strict';
// Right-click to show the transcript. Hover must not reveal it. Keep the panel open through recognition and
// close it when the session ends.
function createDetails(change){
 let open=false,available=false;
 function set(value){
  if(!value)open=false;
  available=value;
  return open;
 }
 function toggle(){
  if(!available)return false;
  open=!open;
  change();
  return true;
 }
 return {set,toggle,visible:()=>open};
}
module.exports=createDetails;
