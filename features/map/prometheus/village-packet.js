import {Box,Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {buildVillage} from './room-geometry.js';
import {village} from './gaia-layout.js';
import {floorSamples,restoreFloor} from './gaia-max-contact.js';

// Only the fixed public set can go through this path. The worker has no
// access to a live board, its door states, tokens, discovery or lamps.
export function villagePacket({terrain,objects,withFar}){
  const parts=buildVillage({...village,floor:true},terrain,objects,withFar);
  const transfers=new Set();
  function pack(node){
    if(!node)return;
    const {position:p,label,geometry:g,material:m}=node;
    const spec={label,position:[p.x,p.y,p.z]};
    if(!g)return {...spec,children:node.children.map(pack)};
    const {min,max}=g.bounds3D;
    const arrays={positions:g.positions,normals:g.normals,indices:g.indices,uvs:g.uvs,
      colors:g.attributes.aColor.buffer.data};
    const heights=floorSamples(g.positions);
    for(const a of Object.values(arrays))if(a)transfers.add(a.buffer);
    if(heights)transfers.add(heights.buffer);
    return {...spec,arrays,heights,min:[min.x,min.y,min.z],max:[max.x,max.y,max.z],
      cast:node.castShadow,receive:node.receiveShadow,culling:m.state.culling,
      roughness:m.roughness,metallic:m.metallic,bits:m.extraBits,phase:m.data.ruinPhase,sway:m.data.gaiaSeconds};
  }
  const packet=[];
  for(const [key,{node,far}] of parts)packet.push({key,node:pack(node),far:pack(far)});
  return {packet,transfers:[...transfers]};
}

// Keep independent Pixi lifetimes on the two devices. The height field,
// surface colours and normals are already final when the buffers arrive.
export function restoreVillagePart(spec){
  if(!spec)return;
  let node;
  if(spec.arrays){
    const bounds3D=new Box();
    bounds3D.min.set(...spec.min);bounds3D.max.set(...spec.max);
    const geometry=new Geometry3D({...spec.arrays,dynamic:true,interleave:false,quantizeNormals:false,bounds3D});
    if(spec.heights)restoreFloor(geometry.positions,spec.heights);
    const material=new Material3D({vertexColors:true,metallic:spec.metallic,roughness:spec.roughness,extraBits:spec.bits});
    material.state.culling=spec.culling;
    if(spec.phase!==undefined)material.data.ruinPhase=spec.phase;
    if(spec.sway!==undefined)material.data.gaiaSeconds=spec.sway;
    node=new Mesh3D({geometry,material,castShadow:spec.cast,receiveShadow:spec.receive});
  }else{
    node=new Container3D();
    for(const child of spec.children)node.addChild(restoreVillagePart(child));
  }
  node.label=spec.label;
  node.position.set(...spec.position);
  return node;
}
