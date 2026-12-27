import {queuePressure} from '../../features/map/prometheus/pixi-timing.js';

// Pointer events may arrive faster than both RAF and the GPU. Keep one
// scheduled frame and read the last requested angle only when it can draw.
// In a paused view keep polling a busy GPU even after the finger is lifted.
export function cameraFrames({scene,needed,draw,failed,blocked}){
  const pressure=queuePressure({});
  let frame=null,last,stopped=false;
  function request(){
    if(!stopped&&frame===null)frame=requestAnimationFrame(tick);
  }
  function tick(now){
    frame=null;
    if(stopped||!needed())return;
    try{
      if(pressure.ready(scene,now)){
        const dt=Math.min(100,now-(last??now));
        last=now;
        draw(now,dt);
      }else blocked?.(now);
      // Check once more on the next tick. A fresh event may come in just
      // before it. If the gesture is over this exits without another draw.
      request();
    }catch(error){stop();failed(error);}
  }
  function stop(){
    stopped=true;
    if(frame!==null)cancelAnimationFrame(frame);
    frame=null;
  }
  if(needed())request();
  return {request,stop};
}
