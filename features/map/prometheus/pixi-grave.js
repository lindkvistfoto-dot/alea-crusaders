import {Container3D,Geometry3D,Material3D,Mesh3D,Skeleton} from '@pixi/3d';
import {graveModel,gravePose,palette} from './grave-model.js';
import {unpack} from './magic-data.js';

// Keep the 144-bone chain solver. Send matrices to the GPU instead of
// rasterising a CPU bitmap of Astrid and the ghost together.
export async function createGrave(signal){
  const bytes=await unpack(new URL('./gravgast-39.bin',import.meta.url),signal);
  signal.throwIfAborted();
  const {rig,models}=graveModel(bytes);
  const {v,faces}=models.at(-1),n=v.length/12;
  const positions=new Float32Array(3*n),normals=new Float32Array(3*n);
  const colors=new Float32Array(4*n),joints=new Uint8Array(4*n),weights=new Float32Array(4*n);
  for(let i=0,k=0;i<n;i++,k+=12){
    const tag=v[k+6],shade=v[k+7]*(.81+v[k+8]*.32);
    for(let d=0;d<3;d++){
      positions[3*i+d]=v[k+d];normals[3*i+d]=v[k+3+d];
      colors[4*i+d]=(palette[tag][d]/255)**2.2*(tag===3?4.7:shade);
    }
    colors[4*i+3]=1;
    joints[4*i]=v[k+9];joints[4*i+1]=v[k+10];
    weights[4*i]=v[k+11];weights[4*i+1]=1-v[k+11];
  }
  const m=new Float32Array(144*16),node=new Container3D();
  const skeleton=new Skeleton({parent:new Int16Array(144).fill(-1),
    joints:Int16Array.from({length:144},(_,i)=>i),inverseBindMatrices:m});
  const material=new Material3D({roughness:.6,metallic:.18,vertexColors:true,doubleSided:true});
  const geometry=new Geometry3D({positions,normals,colors,joints,weights,indices:faces,interleave:false,quantizeNormals:false});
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
  return {node,pose,destroy(){node.destroy({children:true,geometry:true,material:true});skeleton.destroy();}};
}
