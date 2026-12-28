import {boardProfile} from '../../features/map/prometheus/quality.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {frameMeter} from '../../features/map/prometheus/frame-meter.js';
import {queuePressure} from '../../features/map/prometheus/pixi-timing.js';
import {secondCamera} from '../../features/map/prometheus/second-camera.js';
import {mageFrame,flameFrame} from '../../features/map/prometheus/magic-events.js';

export const models={astrid:'Astrid',lyra:'Lyra',evalin:'Evalin',guard:'Skelettvakt',grave:'Gravgast',fire:'Eldsalamander'};
export function soloList(key){
  const levels=['real3d','max3d'];
  return Object.keys(models).filter(model=>key==='all'||key===model).flatMap(model=>
    levels.flatMap(quality=>['off',...levels].map(lens=>({terrain:'none',model,quality,lens}))));
}

export function idle(model,now){
  const time=now/1000;
  const item={id:model,model,x:0,y:0,r:1,angle:0,scale:1,active:true,kind:'miss',t:0,life:{time},
    kit:model==='grave'?'solo-grave':'right-dual',source_type:['guard','grave'].includes(model)?'monster':model==='fire'?'npc':'character'};
  if(model==='lyra')item.data=mageFrame(now,0);
  if(model==='evalin')item.data={clip:0,t:time%5,armed:true,mirror:false,source_type:'character'};
  if(model==='fire')item.data=flameFrame(now,0);
  return item;
}

// Use the production renderers and close-up scheduler. No board, SVG
// projection, tactical markers, room or campaign is submitted to Pixi.
export function singleModel(run,map,fail){
  const {s,pass:{quality,model}}=run,profile=boardProfile(quality);
  const measurement=frameMeter(),gate=queuePressure(measurement);
  const op=new AbortController(),stats={actors:0,frames:0,backend:'WebGPU'};
  const viewport={clientWidth:run.width,clientHeight:run.height,
    viewBox:{baseVal:{x:-2,y:-2,width:4,height:4}}};
  let scene,recovering=false;
  s.actors=[{id:model,name_snapshot:models[model]}];
  s.fight={...s.fight,active_actor_id:model};
  s.actions=[];
  const lost=()=>{if(!op.signal.aborted)fail();};
  const close=secondCamera(async options=>{
    if(options.backend!=='webgpu')throw Error('WebGPU');
    if(scene?.openCamera)return scene.openCamera(options);
    const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
    return createScene(options);
  },measurement);
  s.acquireRoom({profile,backend:'webgpu',signal:op.signal,lost}).then(value=>{
    if(op.signal.aborted)return value.destroy();
    scene=value;
    scene.canvas.style.position='absolute';
    scene.canvas.style.inset='0';
    map.after(scene.canvas);
  }).catch(lost);
  function render(now){
    if(!scene)return;
    measurement.scenePulse(now);
    if(!gate.ready(scene,now)){
      recovering=true;
      if(stats.frames&&close.independent()){
        const item={...idle(model,now),shown:true};
        close.update(s,[item],null,now,true,!scene.software,undefined,profile.fps>=60,true);
      }
      return;
    }
    const sample=measurement.sceneSample('action',undefined,now,60);
    const items=[idle(model,now)];
    const rect=framing(viewport,items,profile,'fight',model,undefined,s.yaw,{pitch:s.pitch,limit:scene.limit});
    rect.cam.mid=model==='grave'?1.65:model==='fire'?1.55:model==='evalin'?0.61:.98;
    rect.timeOfDay=s.timeOfDay;
    rect.film=profile.shadows==='ultra';
    const ready=scene.draw(items,rect,sample);
    if(!ready?.length)return;
    stats.actors=ready.length;
    stats.frames++;
    measurement.sceneFrame(sample,scene.name,rect.w,rect.h,ready.length);
    close.update(s,ready,null,now,recovering,!scene.software,undefined,profile.fps>=60);
    recovering=false;
  }
  return {measurement,render,stats:()=>({scene:stats}),stop(){
    op.abort();close.stop();gate.reset();scene?.destroy();scene=null;
  }};
}
