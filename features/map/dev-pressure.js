// DEV only. The five-second lifecycle ticks can coincide across services.
// Wake each disconnected service independently, keeping tick as a safety net.
export function retryWake(state,tick){
 let timer;
 function cancel(){clearTimeout(timer);timer=undefined;}
 function schedule(){
  cancel();
  if(globalThis.ALEA_SUPABASE_CONFIG?.name!=='development')return;
  const delay=state.retryMs+Math.floor(Math.random()*1200);
  state.nextAttempt+=delay-state.retryMs;
  timer=setTimeout(()=>{timer=undefined;tick()},delay);
 }
 return {cancel,schedule};
}
