// One timestamp for both views. Give a busy moving close-up one display
// pulse to catch up, never wait on a promise or stall the map indefinitely.
export function pairedClock(camera,meter){
  let waiting=false;
  return {
    reset(){waiting=false;},
    ready(state,now){
      if(camera.canPair(state,now)){
        waiting=false;
        return true;
      }
      // Another wait is allowed only after the lens has recovered.
      if(waiting)return true;
      waiting=true;
      meter.secondBusy?.();
      return false;
    }
  };
}
