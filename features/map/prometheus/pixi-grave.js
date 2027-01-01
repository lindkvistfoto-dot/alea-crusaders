import {Container3D,Geometry3D,Material3D,Mesh3D,Skeleton} from '@pixi/3d';
import {gravePose} from './grave-model.js';
import {graveRig} from './grave-rig.js';
import {graveData} from './grave-load.js';

// Only immutable arrays cross cameras. The Pixi geometry object belongs
// to one renderer and survives until its last local mesh is released.
const geometries=new WeakMap();
export async function createGrave(signal,sharedModel,lifetime){
  const {spec,geometry:data,tracks}=await graveData(signal,sharedModel,lifetime);
  signal.throwIfAborted();
  lifetime?.throwIfAborted();
  const rig=graveRig(spec,tracks);
  const m=new Float32Array(144*16),node=new Container3D();
  const skeleton=new Skeleton({parent:new Int16Array(144).fill(-1),
    joints:Int16Array.from({length:144},(_,i)=>i),inverseBindMatrices:m});
  const material=new Material3D({roughness:.6,metallic:.18,vertexColors:true,doubleSided:true});
  let slot=geometries.get(lifetime);
  if(!slot){
    slot={users:0,geometry:new Geometry3D({...data,interleave:false,quantizeNormals:false})};
    if(lifetime)geometries.set(lifetime,slot);
  }
  slot.users++;
  const {geometry}=slot;
  node.addChild(new Mesh3D({geometry,material,skeleton,castShadow:true,receiveShadow:true}));
  function pose({kind,t,life,incoming,defense,weak}){
    const p=gravePose(rig,kind,t,incoming,defense,life,false,weak);
    for(let j=0;j<144;j++){
      const a=p.axes[j],o=rig.bones[j].origin;
      for(let d=0;d<3;d++){
        const i=j*16+[0,2,1][d];
        let h=p.world[j][d];
        for(let k=0;k<3;k++){
          m[i+4*k]=p.scale*a[3*d+k];
          h-=m[i+4*k]*o[k];
        }
        m[i+12]=h;
      }
      m[j*16+15]=1;
    }
    skeleton.dirty=true;
  }
  function destroy(){
    if(!slot)return;
    node.destroy({children:true,material:true});
    skeleton.destroy();
    if(--slot.users===0){
      geometries.delete(lifetime);
      geometry.destroy(true);
    }
    slot=null;
  }
  return {node,pose,destroy};
}
