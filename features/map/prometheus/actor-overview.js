import {mobileBoard} from './quality.js';
import {Geometry3D} from '@pixi/3d';
import {yieldToPage} from './max-stream.js';

function request(mesh,model){
  const g=mesh.geometry;
  if(!g?.dynamic||g.morphTargetCount)return;
  const size=g.indexCount||g.indices.length,uint32=g.indices instanceof Uint32Array;
  if(g.hairData){
    const {len,count}=g.hairData;
    if(len>=15&&size>=1500)return {size,uint32,len,count};
    return;
  }
  const lengths=g.overviewLengths;
  if(lengths)return {size,uint32,lengths,count:lengths.length};
  const attr=g.attributes.aPosition;
  if(size<30000||attr?.format!=='float32x3'||attr.stride!==12||attr.offset||
    !(attr.buffer.data instanceof Float32Array)||size!==g.indices.length)return;
  // Lyra's Blender exports are in decimetres until the rig's root transform.
  const scale=model==='lyra'&&mesh.label?.startsWith('131/') ? .096 : 1;
  return {positions:attr.buffer.data,indices:g.indices,scale};
}

function projectedRadius({cam,h},{x,y,z}){
  const depth=cam.D+(cam.mid-y-1.6)*cam.s-(x*cam.tx+z*cam.tz)*cam.c;
  return (cam.ortho?cam.k:cam.F/depth)*h/cam.ch;
}

// Hysteresis prevents an orbit or breathing motion from rebuilding the
// batch on both sides of a single boundary. These are rendered pixels per
// world unit, independent of DPR, device names and frame rate.
function boardLevel(rect,position,current){
  const {cam,principals}=rect;
  if(!cam||cam.near||cam.face||principals)return 'full';
  const radius=projectedRadius(rect,position);
  if(!(radius>0)||radius>(current==='full'?180:204))return 'full';
  return radius<=(current==='wide'?110:96)?'wide':'medium';
}

export function boardDetail(node,model,profile,signal){
  if(profile.camera2||!(profile.board151||profile.evalinBoard)||
    !['astrid','lyra','evalin'].includes(model))return;
  return detail(node,model,signal,boardLevel,mobileBoard(profile));
}

// Camera 2 marks even a full-body shot as near. Require a live principal
// and actual room around the entire body. A small portrait window alone
// cannot opt into this tier.
function lensLevel(rect,position,current,p){
  const {cam,principals,backdrop,wound,blade,shot,h}=rect;
  if(!principals||!p||p.background||!(p.active||shot)||cam?.face!==false||
    cam.ortho||backdrop?.inspect||wound||blade||p.hitZone||p.cameraZone)return 'full';
  const radius=projectedRadius(rect,position);
  const height=p.model==='evalin'?1.22:1.95;
  return radius>0&&radius<=(current==='lens'?300:285)&&radius*height<=h*.82?'lens':'full';
}

// Never simplify a face, eye, beak, weapon, effect or unknown attachment.
// These labels come from the production rigs. Unlabelled rigs stay full.
const lensPart=/^(?:131\/(?:body|hood|sjal|cloak|skirt|sleeves|belt|boots|lace|hair)|body\/(?:featherBody|leather|clothTrim|feather|cloth|clothWrap))$/;
export function lensDetail(node,model,profile,signal){
  if(!profile.camera2||!profile.astridMax||!['lyra','evalin'].includes(model))return;
  return detail(node,model,signal,lensLevel);
}

// Both WebGL and WebGPU cache draw counts with the geometry. Swap via
// Mesh3D's setter. Never edit a live index buffer or copy the shared rig.
const tiers={wide:{segments:6,step:.007},medium:{segments:11,step:.0045},lens:{segments:16,step:.0024}};
// The mobile board uses dense targets. An orthographic cell spans at
// most 0.99 / 1.33 render pixels per axis at the two upper zoom cutoffs.
// Keep the original cells on the face. The full rig, including expression
// morphs, is restored synchronously on a close cut.
const mobileTiers={wide:{segments:4,step:.009},medium:{segments:6,step:.0065}};
const portraitPart=/^(?:131\/(?:face|eyes|glass)|body\/(?:eyes|eyelids|beak))$/;
function detail(node,model,signal,select,mobile=false){
  const records=[];
  let worker,active='full',cursor=0,pending;
  function collect(mesh){
    const job=(select===boardLevel||lensPart.test(mesh.label))&&request(mesh,model);
    if(job)records.push({job,mesh,full:mesh.geometry});
    for(const child of mesh.children||[])collect(child);
  }
  function stop(){
    worker?.terminate();
    worker=pending=null;
  }
  // A single dense body surface can exceed 15 MiB. Bound synchronous
  // copies, then transfer just the requested views. The full rig can be
  // rendering in camera 2 throughout preparation.
  async function next(){
    while(cursor<records.length&&records[cursor][active])cursor++;
    if(cursor===records.length||signal.aborted)return stop();
    const record=records[cursor++],{job}=record;
    pending={record,tier:active};
    try{
      const {segments,step}=mobile&&!portraitPart.test(record.mesh.label)?mobileTiers[active]:tiers[active];
      if(!job.positions)return worker.postMessage({...job,segments,balanced:mobile});
      const message={step:step/job.scale};
      for(const key of ['positions','indices']){
        const source=job[key],dest=message[key]=new source.constructor(source.length);
        const block=1048576/source.BYTES_PER_ELEMENT;
        for(let i=0;i<source.length;i+=block){
          if(i)await yieldToPage();
          if(!worker||signal.aborted)return stop();
          dest.set(source.subarray(i,i+block),i);
        }
      }
      worker.postMessage(message,[message.positions.buffer,message.indices.buffer]);
    }catch{stop();}
  }
  function start(){
    if(!records.length||records.every(record=>record[active]))return;
    try{worker=new Worker(new URL('./actor-overview-worker.js',import.meta.url),{type:'module'});}
    catch{return stop();}
    worker.onmessageerror=worker.onerror=stop;
    worker.onmessage=({data})=>{
      if(!worker||signal.aborted)return stop();
      const {record,tier}=pending,{mesh,full}=record;
      record[tier]=full;
      if(data){
        const overview=new Geometry3D({attributes:full.attributes,indices:data,
          bounds3D:full.bounds3D,dynamic:true,extraBits:full.extraBits});
        if(full.hairData)overview.hairData=full.hairData;
        record[tier]=overview;
      }
      if(active===tier)mesh.geometry=record[tier];
      next();
    };
    next();
  }
  return {
    get preparing(){return !!worker;},
    update(rect,position,p){
      const tier=select(rect,position,active,p);
      if(tier===active)return;
      active=tier;
      if(!records.length)collect(node);
      // A cold change between board levels keeps the last ready mesh.
      // Zooming to a portrait restores full detail synchronously.
      for(const record of records)if(record[tier])record.mesh.geometry=record[tier];
      cursor=0;
      if(!worker&&tier!=='full')start();
    },
    destroy(){
      stop();
      for(const {mesh,full,wide,medium,lens} of records){
        mesh.geometry=full;
        for(const overview of [wide,medium,lens]){
          if(!overview||overview===full)continue;
          const buffer=overview.indexBuffer;
          overview.destroy(false);
          buffer.destroy();
        }
      }
      records.length=0;
    }
  };
}
