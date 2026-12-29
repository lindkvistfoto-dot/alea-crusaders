import {Geometry3D,Material3D,Mesh3D,PointLight} from '@pixi/3d';
import {decodeElement} from './element-data.js';
import {sharedRig} from './element-rig.js';
import {fireConfig} from './fire-41.js';
import {fireSkin,fireZone,fireWisps} from './fire-max.js';
import {unpack} from './magic-data.js';

// Rising currents in rest coordinates stay attached to the skin during
// attacks. The shared scene supplies the depth buffer and lighting.
function currents(type,uv,vec){
  return `
    ${type} flowX = ${uv}.x * 29.0;
    ${type} flowZ = ${uv}.y * 17.0 - material.flameTime * 4.1;
    ${type} swirl = sin(flowX + flowZ * 0.37);
    ${type} flux = sin(flowZ + swirl) + 0.55 * sin(flowZ * 1.77 + 2.3 * cos(flowX * 0.61));
    ${type} threads = sin(flowZ * 3.28 + 2.67 * swirl + 1.8 * sin(flowX * 2.84));
    ${type} heat = smoothstep(-1.26, 1.41, flux + threads * 0.46);
    ${type} hot = heat * heat;
    emissive = albedo * ${vec}(0.18 + heat * 1.72, 0.02 + hot * 1.64, hot * heat * 2.21) * material.flamePower;
    albedo *= 0.14;
  `;
}
const flame={
  name:'prometheusFlame',
  bindings:{material:{flameTime:'f32',flamePower:'f32'}},
  gl:{fragment:{material:currents('float','vUV','vec3')}},
  gpu:{fragment:{material:currents('let','input.vUV','vec3f')}}
};

function flameSkin(actor,rig,first,last,indices,max){
  const {V,spec}=rig,count=last-first;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const colors=new Float32Array(count*4),uvs=new Float32Array(count*2);
  const joints=new Uint8Array(count*4),weights=new Float32Array(count*4);
  for(let i=0;i<count;i++){
    const a=17*(i+first);
    for(let k=0;k<3;k++){
      positions[i*3+k]=V[a+k];
      normals[i*3+k]=V[a+3+k];
    }
    uvs[2*i]=V[a]+.42*V[a+1];
    uvs[2*i+1]=V[a+2]+.29*V[a+1];
    for(let k=0;k<4;k++){
      joints[4*i+k]=V[a+9+k];
      weights[4*i+k]=V[a+13+k];
    }
  }
  for(const [name,start,length,material] of spec.ranges){
    if(start<first||start>=last)continue;
    const eye=material===1||name.startsWith('Eye.');
    if(max){
      const zone=fireZone(name,eye);
      for(let j=start;j<start+length;j++){
        const i=j-first;
        for(let k=0;k<3;k++)colors[i*4+k]=V[17*j+6+k];
        colors[i*4+3]=1;
        uvs[i*2]=zone;
        // The source has 18 vertices around each lock ring.
        uvs[i*2+1]=zone===5?Math.floor((j-start)/18)/(length/18-1):0;
      }
      continue;
    }
    const hot=name==='Crown'||name.startsWith('lock')||name.endsWith('.line');
    const tint=eye?[4,2.7,.76]:hot?[2.1,.62,.06]:[1.16,.19,.021];
    for(let j=start;j<start+length;j++){
      const shade=(V[17*j+6]+V[17*j+7]+V[17*j+8])*.63;
      const k=4*(j-first);
      for(let d=0;d<3;d++)colors[k+d]=shade*tint[d];
      colors[k+3]=1;
    }
  }
  // Only the Form range needs the ten facial targets. Retain the source
  // precision without allocating empty morph data for the rest of the mesh.
  const morphTargets=first===0?rig.mkeys.map(key=>{
    const [ids,deltas]=spec.morph[key],offsets=new Float32Array(positions.length);
    for(let j=0;j<ids.length;j++){
      for(let k=0;k<3;k++)offsets[3*ids[j]+k]=deltas[j][k]*1e-6;
    }
    return {positions:offsets};
  }):undefined;
  const geometry=new Geometry3D({dynamic:true,positions,normals,uvs,colors,joints,weights,indices,morphTargets,
    interleave:false,quantizeNormals:false});
  const material=new Material3D({vertexColors:true,doubleSided:true,extraBits:[max?fireSkin:flame]});
  return actor.node.addChild(new Mesh3D({geometry,material,skeleton:actor.skeleton}));
}

// Decode once for both cameras and the hand effect. Only read-only bind
// data crosses this boundary. Each actor has its own palette, indices
// for the draw, skeleton, materials, lights and animation state.
let template;
async function decode(bytes){
  if(typeof Worker==='function'){
    let worker,timer;
    try{
      worker=new Worker(new URL('./element-worker.js',import.meta.url),{type:'module'});
      return await new Promise((resolve,reject)=>{
        timer=setTimeout(reject,5000);
        worker.onmessage=({data})=>data?.V&&data.indices&&data.spec?resolve(data):reject();
        worker.onerror=worker.onmessageerror=reject;
        const copy=bytes.slice(0);
        worker.postMessage(copy,[copy]);
      });
    }catch{/* Standalone and older browsers retain the original decoder. */}
    finally{clearTimeout(timer);worker?.terminate();}
  }
  return decodeElement(bytes);
}

export async function createElement(actorSkin,signal,{fireMax=false}={},conjuring=false){
  signal?.throwIfAborted();
  template??=unpack(new URL('./element-41.bin',import.meta.url)).then(decode).catch(error=>{
    template=null;throw error;
  });
  const {spec,V,indices:source}=await template;
  signal?.throwIfAborted();
  const rig=sharedRig(spec,V,source,true),actor=actorSkin(rig.bones.length);
  const {skin,count}=rig.spec,cut=rig.indices.findIndex(i=>i>=skin);
  const form=flameSkin(actor,rig,0,skin,rig.indices.slice(0,cut),fireMax);
  // During preparation only the emerging upper body and flowing locks
  // are visible. Leave the base and ground arcs to the actual summon.
  let indices=rig.indices.slice(cut);
  if(conjuring){
    const ranges=rig.spec.ranges;
    const column=ranges.find(([name])=>name==='Column')[1];
    const locks=ranges.find(([name])=>name.startsWith('lock'))[1];
    let end=0;
    for(let i=0;i<indices.length;i+=3){
      const id=indices[i];
      if(id>=column&&id<locks)continue;
      indices[end++]=id;indices[end++]=indices[i+1];indices[end++]=indices[i+2];
    }
    indices=indices.subarray(0,end);
  }
  const plume=flameSkin(actor,rig,skin,count,indices.map(i=>i-skin),fireMax);
  const wisps=fireMax&&fireWisps(actor,rig);
  const meshes=wisps?[form,plume,wisps]:[form,plume];
  if(conjuring)for(const mesh of meshes)mesh.castShadow=false;
  const lamp=actor.node.addChild(new PointLight({color:0xff7c28,range:1.55,radius:.35}));
  function pose({clip,t,time=t},marker){
    const p=rig.pose(clip,t),style=fireConfig(p,time);
    // Board movement already follows the token. Cancel the rig's glide.
    const glide=p.world[0][0];
    actor.update(rig.paletteAt(p),true,1,glide);
    form.weights.set(p.expression);
    const power=style[1]+.28*style[4]+.16*style[5]+.23*style[7];
    if(wisps)wisps.material.data.flameLife=p.scale;
    for(const mesh of meshes){
      mesh.material.data.flameTime=time;
      mesh.material.data.flamePower=power;
    }
    const [x,y,z]=p.q.t9.v;
    lamp.position.set(glide-x,z,y);
    lamp.visible=!conjuring;
    lamp.intensity=p.scale*.42*power;
    // The wider lighting pass and airborne embers follow the animated source.
    if(marker)marker.fire={x:glide-x,y:z,z:y,strength:p.scale*power,time};
  }
  pose({clip:0,t:0});
  return {node:actor.node,pose,destroy:actor.destroy};
}
