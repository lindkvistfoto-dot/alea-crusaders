import {completeVillage} from './gaia-layout.js';
import {villageTiers} from './room-geometry.js';
import {restoreVillagePart} from './village-packet.js';
import {yieldToPage} from './max-stream.js';

const dispose=node=>node?.destroy({children:true,geometry:true,material:true});
const pools=new WeakMap();

// Share immutable arrays while two lenses use the same release. The last
// lease cancels an outstanding request and releases the CPU-side cache.
function request(owner,key,config){
  let pool=pools.get(owner);
  if(!pool)pools.set(owner,pool=new Map());
  let job=pool.get(key);
  if(!job){
    const worker=new Worker(new URL('./village-worker.js',import.meta.url),{type:'module',name:'GAIA • landskap'});
    let resolve,timer;
    const packet=new Promise(done=>{resolve=done;});
    function finish(data){
      clearTimeout(timer);
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate();
      resolve(data);
    }
    job={packet,users:0,cancel:()=>{if(worker.onmessage)finish(null);}};
    pool.set(key,job);
    worker.onmessage=event=>finish(event.data);
    worker.onerror=worker.onmessageerror=()=>finish(null);
    timer=setTimeout(job.cancel,30000);
    try{worker.postMessage(config);}catch{finish(null);}
  }
  job.users++;
  return {packet:job.packet,release(){
    if(--job.users===0){job.cancel();pool.delete(key);}
  }};
}

// No scene is attached here. Only roomGeometry, with a freshly authorised
// source, may take ownership at a draw boundary. An old reply cannot attach
// a door, token, or any other state from a previous scene.
export function villageLoader(profile,owner,signal,upload){
  let current,applied,disabled=false;
  function retire(){
    const job=current;
    if(!job)return;
    current=null;
    job.request.release();
    for(const {node,far} of job.parts.values()){dispose(node);dispose(far);}
    job.parts.clear();
  }
  function reset(){applied=undefined;retire();}
  signal.addEventListener('abort',reset,{once:true});
  async function prepare(job){
    try{
      const data=await job.request.packet;
      if(job!==current||signal.aborted)return;
      if(!data?.length)throw Error('Missing GAIA batch');
      let last=performance.now();
      for(const row of data){
        if(job!==current||signal.aborted)return;
        const part={node:restoreVillagePart(row.node)};
        job.parts.set(row.key,part);
        if(profile.camera2)part.far=restoreVillagePart(row.far);
        if(upload){
          await upload(part.node);
          if(part.far&&job===current)await upload(part.far);
        }
        if(performance.now()-last>=3){
          await yieldToPage();
          last=performance.now();
        }
      }
      job.ready=true;
    }catch{
      if(job===current){reset();disabled=true;}
    }
  }
  function ready(room,scenery){
    if(disabled||signal.aborted||typeof Worker==='undefined')return true;
    const v=room?.village;
    // secondPlace adds the paved floor even over a painted overview.
    if(!v||(!v.floor&&!profile.camera2)||v.max===false){reset();return true;}
    if((!current||current.cells!==v.cells)&&!completeVillage(v.cells)){reset();return true;}
    const {terrain,objects}=villageTiers(profile,scenery);
    if(current&&current.terrain===terrain&&current.objects===objects){
      current.cells=v.cells;
      return current.ready||!!applied;
    }
    // A changed quality setting may take seconds to prepare. Keep rendering
    // poses, live doors, lights and input at the installed tier until the
    // replacement is complete. Never carry a view into an unreleased room.
    retire();
    if(!terrain||applied?.terrain===terrain&&applied.objects===objects)return true;
    try{
      const slot=request(owner,terrain+'/'+objects,{terrain,objects,withFar:true});
      const job=current={cells:v.cells,terrain,objects,
        request:slot,ready:false,parts:new Map()};
      prepare(job);
      return !!applied;
    }catch{disabled=true;return true;}
  }
  function take(key){
    if(!current?.ready)return;
    const part=current.parts.get(key);
    if(part){
      current.parts.delete(key);
      if(!current.parts.size)applied={terrain:current.terrain,objects:current.objects};
    }
    return part;
  }
  return {ready,take,reset,get pendingTier(){return current&&!current.ready?applied:undefined;}};

}
