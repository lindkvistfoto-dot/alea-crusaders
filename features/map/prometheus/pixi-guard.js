import {Container3D,Geometry3D,Material3D,Mesh3D,Skeleton} from '@pixi/3d';
import {duelParts} from './duel-model.js';
import {unpack} from './magic-data.js';
import {rig} from './renderer.js';

const FIRST=40,JOINTS=18,ORIGIN=Math.sqrt(3)/2;
const linear=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);

// Keep only the guard's vertices. The old duel model interleaves its parts
// with Astrid's, so the first and last index alone don't delimit a mesh.
function geometry({mesh,parts},pose,faces){
  const vertices=new Map();
  const indices=faces.map(v=>{
    if(!vertices.has(v))vertices.set(v,vertices.size);
    return vertices.get(v);
  });
  const n=vertices.size;
  const positions=new Float32Array(n*3),normals=new Float32Array(n*3);
  const colors=new Float32Array(n*4),joints=new Uint8Array(n*4),weights=new Float32Array(n*4);
  for(const [v,i] of vertices){
    const src=v*10,p=i*3,c=i*4,joint=parts[v],z=joint*16+8;
    for(let d=0;d<3;d++){
      positions[p+d]=mesh[src+d];
      colors[c+d]=linear[mesh[src+6+d]];
    }
    // Limb length is constant and encoded in the third column. Cancel its
    // scale for normals just as the original duel vertex shader does.
    const x=mesh[src+3],y=mesh[src+4],h=mesh[src+5]/Math.hypot(pose[z],pose[z+1],pose[z+2]);
    const length=Math.hypot(x,y,h)||1;
    normals[p]=x/length;normals[p+1]=y/length;normals[p+2]=h/length;
    colors[c+3]=weights[c]=1;
    joints[c]=joint-FIRST;
  }
  return new Geometry3D({positions,normals,colors,joints,weights,indices,interleave:false,quantizeNormals:false});
}

function build(model,pose){
  const {indices,ranges}=duelParts(model);
  function part(key,roughness,metallic){
    const {offset,count}=ranges[key],first=offset/indices.BYTES_PER_ELEMENT;
    const material=new Material3D({roughness,metallic,vertexColors:true});
    // The guard can swap handedness without changing its authored normals.
    material.state.culling=false;
    return {geometry:geometry(model,pose,indices.subarray(first,first+count)),material};
  }
  return [part('guard',.59,.23),part('shield',.5,.46),part('weapon',.33,.68)];
}

export async function guardFactory(signal){
  signal?.throwIfAborted();
  const bytes=await unpack(new URL('./astrid-05.bin',import.meta.url),signal);
  signal?.throwIfAborted();
  // The callback samples the original duel solver before its raster pass.
  let draw=rig(bytes,560);
  const parts=draw('miss',0,0,'right-dual',560,build);
  const live=new Set();
  function create(){
    if(!draw)throw Error('PROMETHEUS guard disposed');
    const node=new Container3D(),m=new Float32Array(JOINTS*16);
    const skeleton=new Skeleton({
      parent:new Int16Array(JOINTS).fill(-1),
      joints:Int16Array.from({length:JOINTS},(_,i)=>i),inverseBindMatrices:m
    });
    const [,shield,weapon]=parts.map(part=>node.addChild(new Mesh3D({
      ...part,skeleton,castShadow:true,receiveShadow:true
    })));
    function update(model,rows,side,guardSide,armed,dual){
      // The guard faces -Y in the Z-up pair. Remove its hex offset once,
      // leaving local +Z forward and +Y up for placement by the scene.
      for(let i=FIRST*16,j=0;j<m.length;i+=4,j+=4){
        const translation=j%16===12;
        m[j]=guardSide*rows[i];
        m[j+1]=rows[i+2];
        m[j+2]=-rows[i+1]+(translation?ORIGIN:0);
        m[j+3]=translation?1:0;
      }
      skeleton.dirty=true;
      shield.visible=!armed;
      weapon.visible=armed||dual;
    }
    function pose({kind='miss',t=0,kit='right-dual',life,incoming,defense}){
      draw(kind,t,0,kit,560,update,true,life,incoming,defense);
    }
    function destroy(){
      if(!live.delete(destroy))return;
      node.destroy({children:true});
      skeleton.destroy();
    }
    live.add(destroy);
    pose({});
    return {node,pose,destroy};
  }
  function destroy(){
    if(!draw)return;
    for(const release of live)release();
    for(const {geometry,material} of parts){
      geometry.destroy(true);
      material.destroy();
    }
    draw=null;
  }
  return {create,destroy};
}
