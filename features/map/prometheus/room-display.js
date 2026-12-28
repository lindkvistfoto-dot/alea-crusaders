import {cameraTransition} from './camera-transition.js';
import {frameMeter} from './frame-meter.js';
import {queuePressure} from './pixi-timing.js';
import {framing,cameraMode} from './pixi-camera.js';
import {presets,boardProfile} from './quality.js';
import {explorationCast} from './room-actors.js';
import {roomSurface} from './room-surface.js';
import {roomStage,hasRoom,autoRoom} from './room-stage.js';
import {roomNavigation} from './room-navigation.js';
import {createRoomSource} from './room-source.js';

// Presentation only. The existing adventure view still owns the public
// pieces, movement timeline, map transform, object editor and game actions.
export function roomDisplay(v,{menu,viewport,grid,areas,day,center,current,stage=roomStage()}){
  const read=createRoomSource(),surface=roomSurface(v,viewport);
  const transition=cameraTransition(),meter=frameMeter();
  const pressure=queuePressure(meter);
  const navigation=roomNavigation(viewport,v,menu,current,center);
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const room=(sections,geometry)=>read({map:v.map,gaia:v.gaia,battle:Array.isArray(sections),gm:v.gm,config:v.config,
    areas:areas(),lamps:window.aleaKartakademin?.roomLights?.(v.map.id),objects:v.objects?.roomObjects?.(),sections,grid:geometry,active:current()});
  let lastRoom,lastRows,deferred=false,suspended=false;
  let pending,scene,frame,timer,due=0,shown=false,failed=false,closed=false,mode,session;
  function active(){
    return !closed&&current()&&v.ready&&!v.encounter&&v.layer.isConnected&&!v.overview&&
      !v.objects?.active&&v.hex?.prefs?.motion!==0&&!motion.matches&&!!grid()?.size;
  }
  function stop(){
    cancelAnimationFrame(frame);clearTimeout(timer);frame=timer=null;
    lastRoom=lastRows=null;suspended=false;transition.reset();surface.clear();pending?.abort();pending=undefined;
    if(scene)meter.sceneEvent('stop');
    scene?.destroy();scene=null;due=0;pressure.reset();
    if(shown){menu.endMeasurement();menu.present(null);shown=false;}
  }
  function schedule(delay=0){
    if(frame!=null||closed||failed||document.hidden)return;
    clearTimeout(timer);
    if(delay>20)timer=setTimeout(()=>schedule(),delay-10);
    else frame=requestAnimationFrame(draw);
  }
  function open(backend='webgpu'){
    const request=pending=new AbortController();
    function lost(){
      if(request!==pending||closed)return;
      const retry=backend==='webgpu';
      if(active()&&!document.hidden)meter.sceneEvent(retry?'retry':'fallback');
      stop();
      if(!active()||document.hidden)return;
      if(retry)open('webgl');
      else {failed=true;menu.fallback('pixi');}
    }
    stage.acquire({backend,profile:boardProfile(mode),signal:request.signal,lost}).then(value=>{
      if(request!==pending||!active()){value.destroy();if(request===pending)stop();return;}
      scene=value;meter.sceneEvent('start');
      if(!autoRoom(scene,menu)){
        meter.sceneEvent('fallback');stop();stage.dispose();deferred=true;menu.fallback('software');
        return;
      }
      scene.onLoss=lost;
      menu.fallback(null);schedule();
    }).catch(lost);
  }
  function sync(){
    if(closed)return;
    if(v.encounter){if(pending||shown)stop();return;}
    if(mode!==menu.mode||session!==v.session){
      stop();stage.dispose();failed=deferred=false;mode=menu.mode;session=v.session;
    }
    if(!active()||!presets[mode]?.pixi){
      if(pending||shown)stop();
      return;
    }
    if(document.hidden){
      if(!suspended&&pending)meter.sceneEvent('suspend');
      suspended=true;
      meter.interrupt('hidden');
      cancelAnimationFrame(frame);clearTimeout(timer);frame=timer=null;
      due=0;pressure.reset();
      return;
    }
    // A player may have received a narrower discovery mask while hidden.
    // In that case wait for a fresh authorised frame before showing the overlay.
    if(suspended&&!v.gm&&shown&&(lastRows!==v.rows||lastRoom!==room()))surface.clear();
    suspended=false;
    if(deferred&&!menu.explicit){menu.fallback('software');return;}
    if(!failed)schedule();
  }
  function draw(now){
    frame=null;
    if(!active()||document.hidden||menu.mode!==mode||v.session!==session)return sync();
    const profile=presets[mode]?.pixi;
    if(!profile)return stop();
    try{
      meter.scenePulse(now);
      if(now+1<due)return schedule(due-now);
      const gridNow=grid(),structure=room(),items=explorationCast(v,gridNow,now,structure);
      if(!items.length&&!hasRoom(structure)){
        if(shown||pending)stop();
        return schedule(400);
      }
      if(!pending)return open();
      if(!scene)return;
      if(!pressure.ready(scene,now)){
        if(structure!==lastRoom)surface.clear();
        return schedule();
      }
      const anchors=items.length?items:[{r:gridNow.size,x:0,y:0}];
      const camera=items.length||!['portrait','duel'].includes(menu.camera)?cameraMode(menu.camera):'map';
      const target=framing(v.layer,anchors,profile,camera,v.selected,null,menu.yaw,{pitch:menu.pitch,scale:menu.filmScale,limit:scene.limit});
      if(!target){surface.clear();return schedule(160);}
      const rect=transition.frame(target,now);
      rect.room=structure;rect.scenery=menu.scenery;rect.timeOfDay=day();
      const sample=meter.sceneSample('idle',null,now,profile.fps);
      const ready=scene.draw(items,rect,sample);
      if(!ready){
        pressure.blocked(now);
        if(structure!==lastRoom)surface.clear();
        return schedule();
      }
      pressure.released();lastRoom=structure;lastRows=v.rows;
      if(ready.length||hasRoom(structure)){
        if(!shown){menu.present(center);shown=true;}
        surface.show(scene.canvas,ready,rect.cam,areas());
        meter.sceneFrame(sample,scene.name,rect.w,rect.h,ready.length);
      }else surface.clear();
      due=profile.shadows==='ultra'?0:now+1000/profile.fps;
      schedule(due-now);
    }catch(error){
      if(scene)return scene.onLoss();
      stop();failed=true;menu.fallback('pixi');
    }
  }
  function configure(){
    failed=deferred=false;stop();sync();
  }
  function destroy(){
    closed=true;stop();navigation();stage.dispose();
    motion.removeEventListener('change',sync);
    document.removeEventListener('visibilitychange',sync);
  }
  document.addEventListener('visibilitychange',sync);
  motion.addEventListener('change',sync);
  return {sync,configure,stop,destroy,redraw:sync,room,acquire:stage.acquire,measurement:meter,
    stats:()=>({mode,reason:failed?'pixi':null,scene:{backend:scene?.name}})};
}
