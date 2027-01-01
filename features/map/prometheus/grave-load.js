import {modelData} from './model-data.js';
import {unpack} from './magic-data.js';
import {gravePacket} from './grave-model.js';
import {chainFrames,chainStride} from './grave-rig.js';

function prepare(bytes,signal){
  if(typeof Worker==='undefined')return null;
  let worker;
  try{
    worker=new Worker(new URL('./grave-worker.js',import.meta.url),
      {type:'module',name:'PROMETHEUS • Gravgast 39'});
  }catch{return null;}
  return new Promise(resolve=>{
    let stride=0;
    const tracks=[];
    function stop(){
      if(!worker)return;
      clearTimeout(timer);
      signal.removeEventListener('abort',stop);
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate();
      worker=null;
      // Before publication the caller will decode the original buffer.
      // After publication any missing tracks use the same local solver.
      if(!stride)resolve(null);
    }
    let timer=setTimeout(stop,4000);
    signal.addEventListener('abort',stop,{once:true});
    worker.onerror=worker.onmessageerror=stop;
    worker.onmessage=({data})=>{
      const {id,track,spec,geometry,done}=data??{};
      if(!Number.isInteger(id)||!(track instanceof Float64Array))return stop();
      if(!stride){
        const n=geometry?.positions?.length/3;
        if(id!==0||spec?.bones?.length!==144||spec.chains?.length!==4||
           !spec.chains.every(chain=>Array.isArray(chain?.[2]))||!n||geometry.indices?.length!==71879*3||
           geometry.normals?.length!==3*n||geometry.colors?.length!==4*n||
           geometry.joints?.length!==4*n||geometry.weights?.length!==4*n)return stop();
        const length=chainStride(spec);
        if(!length||track.length!==chainFrames(id)*length)return stop();
        stride=length;
        resolve({spec,geometry,tracks});
      }else if(track.length!==chainFrames(id)*stride)return stop();
      // A very early attack may already have computed this exact track.
      tracks[id]??=track;
      if(done)return stop();
      clearTimeout(timer);
      timer=setTimeout(stop,4000);
    };
    // Keep the original in case worker startup or decoding fails.
    try{worker.postMessage(bytes);}catch{stop();}
  });
}

async function load(signal){
  const bytes=await unpack(new URL('./gravgast-39.bin',import.meta.url),signal);
  signal.throwIfAborted();
  const result=await prepare(bytes,signal);
  signal.throwIfAborted();
  return result??{...gravePacket(bytes),tracks:[]};
}

export function graveData(signal,sharedModel,lifetime=signal){
  return modelData('grave',signal,sharedModel,lifetime,load);
}
