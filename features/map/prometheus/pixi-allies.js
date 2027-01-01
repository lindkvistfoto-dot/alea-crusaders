import {Container3D,FlatMaterial,Geometry3D,Material3D,Mesh3D,PointLight,Skeleton} from '@pixi/3d';
import {cameraHitBit,hitMask,hitPulse} from './hit-zone-pulse.js';
import {finish,lyraCornea} from './pixi-surfaces.js';
import {unpack} from './magic-data.js';
import {preparation} from './ma01c.js';
import {lyraModel} from './lyra-40.js';
import {evalinModel} from './evalin-42.js';
import {buildSurfaces} from './ally-surface.js';
import {filmBoard,filmLevel} from './actor-overview.js';

const linear=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);
const light={fire:0xff570f,air:0xaddfff,water:0x148aff,earth:0xccb83d};

// An offscreen slot owns a saved shadow mask. A cut must change that
// mask instead of enabling a new caster alongside the suppressed ones.
function setCaster(mesh,enabled,omitted){
  if(!omitted)mesh.castShadow=enabled;
  else if(enabled)omitted.add(mesh);
  else omitted.delete(mesh);
}

// The samplers already include inverse bind and hierarchy. Give Pixi one
// identity joint per matrix and update only the palette, never the vertices.
function actorSkin(count){
  const node=new Container3D(),m=new Float32Array(count*16);
  const skeleton=new Skeleton({
    parent:new Int16Array(count).fill(-1),
    joints:Int16Array.from({length:count},(_,i)=>i),inverseBindMatrices:m
  });
  // Source rows are XYZ, Z up. The board owns yaw and position. Its local
  // axes are X east, Y up, Z forward. The elemental was authored facing +Y.
  function update(rows,mirror=false,forward=-1,originX=0){
    const side=mirror?-1:1;
    for(let i=0,j=0;i<rows.length;i+=12,j+=16){
      for(let k=0;k<4;k++){
        const col=j+4*k;
        m[col]=side*rows[i+k];
        m[col+1]=rows[i+k+8];
        m[col+2]=forward*rows[i+k+4];
      }
      m[j+12]-=side*originX;
      m[j+15]=1;
    }
    skeleton.dirty=true;
  }
  function destroy(){
    node.destroy({children:true,geometry:true,material:true});
    skeleton.destroy();
  }
  return {node,skeleton,update,destroy};
}

// Preparation belongs to the asset lifetime. Send detached *copies* of
// the bind mesh so the animation curves sharing its buffer stay playable.
async function surfaceData(key,rig,film,signal){
  if(typeof Worker==='undefined')return buildSurfaces(key,rig,film);
  let worker,abort;
  try{
    worker=new Worker(new URL('./ally-surface-worker.js',import.meta.url),{type:'module',name:'PROMETHEUS • material'});
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason);
      signal?.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data})=>resolve(data);
      worker.onmessageerror=worker.onerror=reject;
      const {count,n,num,body}=rig.info;
      const attributes=rig.attributes.map(x=>x.slice()),faces=rig.faces.slice();
      worker.postMessage({key,rig:{info:{count,n,num,body},attributes,faces},film},
        [...attributes,faces].map(a=>a.buffer));
    });
  }catch{
    signal?.throwIfAborted();
    // A worker policy must not silently lower the selected quality.
    return buildSurfaces(key,rig,film);
  }finally{
    if(abort)signal?.removeEventListener('abort',abort);
    worker?.terminate();
  }
}

function addSurface(actor,{name,spear,data}){
  const metallic=['gold','brass','iron'].includes(name)?.68:0;
  const roughness=metallic?.36:['eyes','gem'].includes(name)?.25:
    ['skin','bone','leather'].includes(name)?.51:.65;
  const glass=actor.max&&name==='cornea';
  const mark=actor.mark&&!spear&&!glass;
  const colors1=mark?(data.colors1??hitMask(actor.key,data)):undefined;
  const geometry=new Geometry3D({...data,colors1,dynamic:!!actor.max,interleave:false,quantizeNormals:false});
  const finishOptions={name,metallic,evalin136:actor.evalin136,evalin134:actor.evalin134,lyraMax:actor.max&&actor.key==='lyra',evalinMax:actor.max&&actor.key==='evalin'};
  const material=new Material3D({roughness,metallic,vertexColors:true,
    ...(glass?{roughness:.14,alphaMode:'blend',alpha:.055}:{}),
    extraBits:glass?[lyraCornea]:[finish(actor.key,finishOptions,true),...(mark?[cameraHitBit]:[])]});
  material.state.culling=false;
  const mesh=new Mesh3D({geometry,material,skeleton:actor.skeleton,castShadow:!glass,receiveShadow:true});
  mesh.label=(spear?'spear/':'body/')+name;
  return actor.node.addChild(mesh);
}

// Evalin's spear has its own contiguous range. Keep it on the same
// skeleton, with visibility controlled by the original loadout/release rule.
function part(actor,rig,from,to){
  const indices=rig.faces.slice(from,to);
  let first=rig.info.count,last=0;
  for(const i of indices){first=Math.min(first,i);last=Math.max(last,i);}
  if(first)for(let i=0;i<indices.length;i++)indices[i]-=first;
  const [xyz,n,rgb,bones,w]=rig.attributes,count=last-first+1;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const colors=new Float32Array(count*4),weights=new Float32Array(count*4);
  const joints=bones.slice(first*4,(last+1)*4);
  for(let i=0;i<count;i++){
    const a=3*(i+first),b=4*(i+first);
    for(let k=0;k<3;k++){
      positions[3*i+k]=xyz[a+k]/12000;
      normals[3*i+k]=n[a+k]/127;
      colors[4*i+k]=linear[rgb[a+k]];
    }
    colors[4*i+3]=1;
    const sum=w[b]+w[b+1]+w[b+2]+w[b+3];
    for(let k=0;k<4;k++)weights[4*i+k]=w[b+k]/sum;
  }
  const geometry=new Geometry3D({positions,normals,colors,joints,weights,indices,interleave:false,quantizeNormals:false});
  const extraBits=actor.detail?[finish(actor.key,{name:actor.key==='evalin'?'feather':'cloth',metallic:0},true)]:[];
  const material=new Material3D({roughness:.65,metallic:0,vertexColors:true,extraBits});
  // Keep the authored normals for mixed triangle winding and mirrored kit.
  material.state.culling=false;
  return actor.node.addChild(new Mesh3D({geometry,material,skeleton:actor.skeleton,castShadow:true,receiveShadow:true}));
}

// An unlit camera-facing disk samples the old two falloffs (hot centre
// and broad halo). The point light also reaches nearby surfaces in 3D.
function castingHand(node,{palm,palmOrigin:a}){
  // Lift the luminous centre just above the skin. Keep depth testing so
  // another actor in front can still occlude the spell.
  const pos=[0,0,.14],rgba=[1,1,1,1],faces=[],sides=20;
  for(const r of [.06,.12,.19,.3,.45,.65,.82,1]){
    const ring=pos.length/3,alpha=r===1?0:Math.min(1,.56*Math.exp(-6*r*r)+Math.exp(-105*r*r));
    for(let i=0;i<sides;i++){
      const angle=i*2*Math.PI/sides,j=ring+i,k=ring+(i+1)%sides;
      pos.push(r*Math.cos(angle),r*Math.sin(angle),.14*(1-r*r));
      rgba.push(1,1,1,alpha);
      if(ring===1)faces.push(0,j,k);
      else faces.push(j-sides,j,k,k,k-sides,j-sides);
    }
  }
  const geometry=new Geometry3D({positions:new Float32Array(pos),colors:new Float32Array(rgba),indices:new Uint16Array(faces)});
  const material=new FlatMaterial({vertexColors:true,doubleSided:true,alphaMode:'blend'});
  material.state.blendMode='add';
  const halo=new Mesh3D({geometry,material,billboardMode:'spherical'});
  const lamp=new PointLight({range:1.2,radius:.1}),back=new PointLight({range:1.35,color:0x589ad9,radius:.25});
  back.position.set(.35,1.66,-.55);
  node.addChild(halo,lamp,back);
  return (rows,{clip,charge=0,rim=0,angle=0},marker)=>{
    const at=i=>rows[i]*a[0]+rows[i+1]*a[1]+rows[i+2]*a[2]+rows[i+3];
    const i=palm*12,x=at(i),y=at(i+8),z=-at(i+4);
    if(marker){
      // Preserve the normalized token anchor used by the projectile layer.
      const c=Math.cos(angle),s=Math.sin(angle);
      marker.hand=[x,y,z];
      marker.palm=[.5+(c*x+s*z)/3.1,.5+((c*z-s*x)*.984808-y*.173648)/3.1];
    }
    back.visible=rim>0;back.intensity=.36*rim;
    halo.visible=lamp.visible=charge>.001;
    lamp.intensity=.13*charge;
    if(!halo.visible)return;
    lamp.color=material.baseColor=light[clip]??light.air;
    lamp.position.set(x,y,z);halo.position.set(x,y,z);
    material.alpha=charge;
    halo.scale.set(.29+.17*charge);
  };
}

export async function createAlly(key,signal,profile={},sharedModel,upload){
  signal?.throwIfAborted();
  if(key==='fire'){
    const {createElement}=await import('./pixi-fire.js');
    return createElement(actorSkin,signal,profile);
  }
  if(key!=='lyra'&&key!=='evalin')throw Error('Unknown PROMETHEUS ally');
  const url=key==='lyra'?new URL('./lyra-40.bin',import.meta.url):new URL('./evalin-42.bin',import.meta.url);
  const bytes=await unpack(url,signal);
  signal?.throwIfAborted();
  const rig=key==='lyra'?lyraModel(bytes):evalinModel(bytes);
  if(key==='lyra'&&profile.lyraMax&&['pixi','maxi'].includes(profile.lyraTier)){
    const {createLyra}=await import('./lyra-139/actor.js');
    signal.throwIfAborted();
    return createLyra({rig,profile,signal,sharedModel,upload,actorSkin,addSurface,castingHand});
  }
  const revision=key==='evalin'&&profile.evalin136===true;
  const tactical=!profile.camera2&&profile.evalinBoard;
  const tier=revision?(tactical==='max'?'boardMax':tactical==='real'?'boardReal':
    profile.evalinMax?'max':profile.shadows?'real':'bas'):undefined;
  const max=key==='lyra'?profile.lyraMax:profile.evalinMax||revision;
  let surfaces;
  if(max){
    surfaces=key==='lyra'?await (await import('./lyra-max.js')).lyraSurfaces(signal,sharedModel):
      await (await import('./evalin-max.js')).evalinSurfaces(signal,sharedModel,rig,tier);
  }else if(profile.shadows)surfaces=await surfaceData(key,rig,profile.shadows==='ultra',signal);
  signal?.throwIfAborted();
  const {n,body,num,palmOrigin}=rig.info,actor=actorSkin(n);
  actor.detail=!!profile.shadows;actor.key=key;
  const {node,destroy}=actor,spear=[],bodyMeshes=[];
  actor.mark=!!profile.camera2;actor.max=max;
  actor.evalin136=revision;
  actor.evalin134=revision||(key==='evalin'&&!!profile.evalin134);
  const filmShadow=revision&&filmBoard(profile);
  let grip,shadowProxy,shadowLevel='full';
  if(surfaces){
    for(const surface of surfaces){
      const mesh=addSurface(actor,surface);
      if(max&&surface.name==='grip')grip=mesh;
      if(surface.spear)spear.push(mesh);
      else if(surface.name!=='cornea')bodyMeshes.push(mesh);
    }
    // Keep the 136 MAX body in the colour pass. The original 42 bind
    // mesh is already in RAM and uses this exact skeleton and mirror pose.
    // Cast the spear separately so dropping it still removes its shadow.
    if(revision&&(filmShadow||tactical||tier==='max'&&profile.board151)&&!profile.camera2&&body>0){
      shadowProxy=part(actor,rig,0,body);
      shadowProxy.label='shadow/evalin';
      shadowProxy.disablePass('opaque');
      if(filmShadow)shadowProxy.castShadow=false;
      else for(const mesh of bodyMeshes)mesh.castShadow=false;
    }
  }else{
    part(actor,rig,0,body??num);
    if(body)spear.push(part(actor,rig,body,num));
  }
  if(upload){
    try{await upload(node);signal.throwIfAborted();}
    catch(error){destroy();throw error;}
  }
  const hand=palmOrigin&&castingHand(node,rig.info);
  let effect;
  function prepareFire(){
    effect??=preparation(node,rig,profile,signal,actorSkin);
    effect.warm();
    return effect;
  }
  function pose(frame,marker,rect,omittedShadows){
    if(filmShadow&&shadowProxy){
      // Only switch the existing shadow pass at a cut. The spear keeps
      // its own caster, so releasing it still changes both passes.
      const next=filmLevel(rect,node.position,shadowLevel);
      if(next!==shadowLevel){
        shadowLevel=next;
        setCaster(shadowProxy,next!=='full',omittedShadows);
        for(const mesh of bodyMeshes)setCaster(mesh,next==='full',omittedShadows);
      }
    }
    const rows=rig.sample(frame.clip,frame.t,revision?{...frame,evalin134:true,evalin136:true}:frame);
    if(key==='lyra'&&(frame.preparation||frame.failure))effect??=preparation(node,rig,profile,signal,actorSkin);
    // Preparation writes its stance into rows. Failure uses the sampled palm.
    if(!frame.failure)effect?.update(frame,rows,marker);
    actor.update(rows,frame.mirror);
    if(grip)grip.weights[0]=rig.trace.gripWeight;
    if(spear.length){
      const show=rig.indexCount(frame)>body;
      for(const mesh of spear)mesh.visible=show;
    }
    hand?.(rows,frame.preparation?{angle:frame.angle}:frame,marker);
    if(frame.failure)effect?.update(frame,rows,marker);
  }
  pose({clip:key==='lyra'?'idle':0,t:0,armed:false});
  return {node,pose,skeleton:actor.skeleton,get spearVisible(){return !!spear[0]?.visible;},prepareFire:key==='lyra'?prepareFire:undefined,shadowProxy,destroy(){effect?.destroy();destroy();},pulse:actor.mark&&bodyMeshes.length?hitPulse(bodyMeshes,false,true):null};
}
