import {breachBit,openFlame} from './fire-impact.js';
import {Geometry3D,Material3D,Mesh3D,PointLight} from '@pixi/3d';
import {decodeElement} from './element-data.js';
import {sharedRig} from './element-rig.js';
import {fireConfig} from './fire-41.js';
import {elementMantle,upperMantle} from './element-max.js';
import {elementSkin,fireSkin,fireZone,fireWisps} from './fire-max.js';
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

function bindData(rig,first,last,indices,shader,mantle,skip){
  const omitted=skip?skip.end-skip.start:0;
  const {V,spec}=rig,sourceCount=last-first-omitted,count=sourceCount+(mantle?.count??0);
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const colors=new Float32Array(count*4),uvs=new Float32Array(count*2);
  const joints=new Uint8Array(count*4),weights=new Float32Array(count*4);
  for(let i=0;i<sourceCount;i++){
    const a=17*(i+first+(skip&&i+first>=skip.start?omitted:0));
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
    if(start<first||start>=last||skip&&start>=skip.start&&start<skip.end)continue;
    const origin=first+(skip&&start>=skip.end?omitted:0);
    const eye=material===1||name.startsWith('Eye.');
    if(shader!==flame){
      const zone=fireZone(name,eye);
      for(let j=start;j<start+length;j++){
        const i=j-origin;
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
      const k=4*(j-origin);
      for(let d=0;d<3;d++)colors[k+d]=shade*tint[d];
      colors[k+3]=1;
    }
  }
  if(mantle){
    positions.set(mantle.positions,3*sourceCount);
    normals.set(mantle.normals,3*sourceCount);
    uvs.set(mantle.uvs,2*sourceCount);
    colors.set(mantle.colors,4*sourceCount);
    joints.set(mantle.joints,4*sourceCount);
    weights.set(mantle.weights,4*sourceCount);
    const start=indices.length-mantle.indices.length;
    for(let i=0;i<mantle.indices.length;i++)indices[start+i]=sourceCount+mantle.indices[i];
  }
  return {positions,normals,uvs,colors,joints,weights,indices};
}

// Only the face needs the ten expression targets. Share them even between
// the miniature and the full form, but let Pixi release the CPU copy once
// every renderer has packed it into its own morph store.
function expressionData(model,rig){
  const existing=model.expressions?.deref();
  if(existing)return existing;
  const {spec,mkeys}=rig;
  const targets=mkeys.map(key=>{
    const [ids,deltas]=spec.morph[key],offsets=new Float32Array(spec.skin*3);
    for(let j=0;j<ids.length;j++){
      for(let k=0;k<3;k++)offsets[3*ids[j]+k]=deltas[j][k]*1e-6;
    }
    return {positions:offsets};
  });
  if(typeof WeakRef==='function')model.expressions=new WeakRef(targets);
  return targets;
}

function flameSkin(actor,data,shader,morphTargets){
  const geometry=new Geometry3D({...data,morphTargets,dynamic:true,interleave:false,quantizeNormals:false});
  const material=new Material3D({vertexColors:true,doubleSided:true,extraBits:[shader,breachBit]});
  return actor.node.addChild(new Mesh3D({geometry,material,skeleton:actor.skeleton}));
}

// Uploads require complete 4-byte words, including when a model evolves.
const indexType=(count,length)=>count<=65535&&length%2===0?Uint16Array:Uint32Array;

function bindPacket(rig,shader,mantle,conjuring){
  const {skin,count,ranges}=rig.spec,cut=rig.indices.findIndex(i=>i>=skin);
  const FaceIndex=indexType(skin,cut);
  const form=bindData(rig,0,skin,new FaceIndex(rig.indices.subarray(0,cut)),shader);
  // 41 stores the head, lower body and locks in contiguous ranges. The
  // hand never draws the middle range. Omit both its indices and vertices.
  const source=rig.indices.subarray(cut);
  let skip,from=source.length,to=source.length;
  if(conjuring){
    const start=ranges.find(([name])=>name==='Column')[1];
    const end=ranges.find(([name])=>name.startsWith('lock'))[1];
    skip={start,end};
    from=source.findIndex(i=>i>=start);
    to=source.findIndex(i=>i>=end);
    if(from<0||to<from||from%3||to%3)throw Error('Eldsalamander 41 hand');
  }
  const length=source.length-(to-from)+(mantle?.indices.length??0);
  const vertices=count-skin-(skip?skip.end-skip.start:0)+(mantle?.count??0);
  const PlumeIndex=indexType(vertices,length),indices=new PlumeIndex(length);
  for(let i=0;i<from;i++)indices[i]=source[i]-skin;
  if(skip)for(let i=to;i<source.length;i++)indices[i-to+from]=source[i]-skin-(skip.end-skip.start);
  const plume=bindData(rig,skin,count,indices,shader,mantle,skip);
  return {form,plume,users:0};
}

// Decode once for both cameras and the hand effect. Reuse read-only
// arrays while a variant is live. Pixi buffer wrappers, morph stores,
// materials, expression weights and palettes stay renderer-local.
let template;
// If the first request was a lighter preset, a later upgrade only needs
// the joint list. Keep the downloaded file and its decode single-flight.
async function decode(bytes,elementMax,bones){
  if(typeof Worker==='function'){
    let worker,timer;
    try{
      worker=new Worker(new URL('./element-worker.js',import.meta.url),{type:'module'});
      return await new Promise((resolve,reject)=>{
        timer=setTimeout(reject,5000);
        worker.onmessage=({data})=>{
          if(bytes&&!(data?.V&&data.indices&&data.spec)||elementMax&&!data?.mantle)return reject();
          resolve(data);
        };
        worker.onerror=worker.onmessageerror=reject;
        const copy=bytes?.slice(0);
        worker.postMessage({bytes:copy,elementMax,bones},copy?[copy]:[]);
      });
    }catch{/* Standalone and older browsers retain the original decoder. */}
    finally{clearTimeout(timer);worker?.terminate();}
  }
  const model=bytes?decodeElement(bytes):{};
  if(elementMax)model.mantle=elementMantle(bones??model.spec.bones);
  return model;
}

export async function createElement(actorSkin,signal,{fireMax=false,elementMax=false,board151=false,camera2=false}={},conjuring=false){
  signal?.throwIfAborted();
  template??=unpack(new URL('./element-41.bin',import.meta.url)).then(bytes=>decode(bytes,elementMax)).catch(error=>{
    template=null;throw error;
  });
  const model=await template;
  signal?.throwIfAborted();
  const {spec,V,indices:source}=model;
  let mantle;
  if(elementMax){
    model.mantle??=decode(null,true,spec.bones).then(data=>data.mantle);
    mantle=await model.mantle;
    if(conjuring)mantle=upperMantle(mantle);
    signal?.throwIfAborted();
  }
  const rig=sharedRig(spec,V,source,true),actor=actorSkin(rig.bones.length);
  const shader=elementMax?elementSkin:fireMax?fireSkin:flame;
  const key=(conjuring?'hand/':'actor/')+shader.name;
  const packets=model.packets??=new Map();
  const packet=packets.get(key)??bindPacket(rig,shader,mantle,conjuring);
  const form=flameSkin(actor,packet.form,shader,expressionData(model,rig));
  const plume=flameSkin(actor,packet.plume,shader);
  const wisps=shader!==flame&&fireWisps(actor,rig,{elementMax,conjuring,board:board151&&!camera2},packet);
  if(elementMax){
    form.label='Element163/form';
    plume.label='Element163/mantle';
    wisps.label='Element163/wisps';
  }
  const meshes=wisps?[form,plume,wisps]:[form,plume];
  if(conjuring)for(const mesh of meshes)mesh.castShadow=false;
  const lamp=actor.node.addChild(new PointLight({color:0xff7c28,range:1.55,radius:.35}));
  function pose(frame,marker){
    const {clip,t,time=t}=frame;
    const p=rig.pose(clip,t,frame),style=fireConfig(p,time);
    // Board movement already follows the token. Cancel the rig's glide.
    const glide=p.world[0][0];
    actor.update(rig.paletteAt(p),true,1,glide);
    const life=openFlame(form,plume,actor.skeleton.inverseBindMatrices,frame.breach);
    form.weights.set(p.expression);
    const power=style[1]+.28*style[4]+.16*style[5]+.23*style[7];
    for(const mesh of meshes){
      if(elementMax||mesh===wisps)mesh.material.data.flameLife=p.scale*life;
      mesh.material.data.flameTime=time;
      mesh.material.data.flamePower=power;
    }
    const [x,y,z]=p.q.t9.v;
    lamp.position.set(glide-x,z,y);
    lamp.visible=!conjuring;
    lamp.intensity=life*p.scale*.42*power;
    // The wider lighting pass and airborne embers follow the animated source.
    if(marker)marker.fire={x:glide-x,y:z,z:y,strength:life*p.scale*power,time};
  }
  pose({clip:0,t:0});
  packets.set(key,packet);
  packet.users++;
  let disposed=false;
  function destroy(){
    if(disposed)return;
    disposed=true;
    packet.users--;
    if(!packet.users)packets.delete(key);
    actor.destroy();
  }
  return {node:actor.node,skeleton:actor.skeleton,pose,destroy};
}
