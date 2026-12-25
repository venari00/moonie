// Run one countdown per visible card. Closing or switching tracks cancels it; the native host keeps the shared
// retry deadline.
export function observeLyrics(lookup, update, {now=Date.now, schedule=setTimeout, cancel=clearTimeout}={}) {
  let live=true,timer=0;
  const later=(fn,delay)=>{timer=schedule(()=>{timer=0;if(live)fn();},delay);};
  const count=(reply)=>{
    if(!live)return;
    const left=reply.retryAt-now();
    if(left<=0){update({status:'loading'});void ask();return;}
    update({...reply,seconds:Math.ceil(left/1000)});
    // Tick at the next whole-second boundary, including the final partial second.
    later(()=>count(reply),left%1000||1000);
  };
  async function ask(stale=0){
    try{
      const reply=await lookup();
      if(!live)return;
      if(reply?.status==='stale'&&stale<4){later(()=>void ask(stale+1),400);return;}
      if(reply?.status==='limited'){
        count({...reply,retryAt:Number.isFinite(reply.retryAt)&&reply.retryAt>now()?reply.retryAt:now()+1000});
        return;
      }
      update(reply);
    }catch{if(live)update({status:'error'});}
  }
  void ask();
  return ()=>{live=false;if(timer)cancel(timer);};
}
