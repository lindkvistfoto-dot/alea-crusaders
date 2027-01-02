import {Geometry3D} from '@pixi/3d';

// pixi-motion.js attaches the three shield surfaces under actor.shield.
// The blade, hilt and jewels share rigid joint 70 but use the same material
// batches as the armour. Split triangles, never hide the entire material.
const sword=70;
function binding(attribute){
  const data=attribute?.buffer?.data;
  if(data&&!attribute.offset&&attribute.stride===4*data.BYTES_PER_ELEMENT)return data;
}

function partition(g,probe){
  const joints=binding(g.attributes.aJoints),weights=binding(g.attributes.aWeights);
  const src=g.indices,n=g.indexCount||src.length;
  if(!joints||!weights||weights.length!==joints.length||
     n>src.length||n%3||g.topology!=='triangle-list')return null;
  // The MAX shoulder pads and straps carry morph targets but no weapon
  // binding. Toggle those whole meshes so all weights stay untouched.
  if(!joints.includes(sword))return {weapon:0,armor:n/3};
  const gear=new Uint8Array(joints.length/4);
  for(let i=0;i<joints.length;i+=4){
    let mask=0;
    for(let k=i;k<i+4;k++)if(weights[k]>0)mask|=joints[k]===sword?1:2;
    if(mask!==1&&mask!==2)return null;
    gear[i/4]=mask===1;
  }
  const filtering=probe==='astridGear'||probe==='astridArmor';
  const out=filtering?new src.constructor(n):null;
  let k=0,weapon=0;
  for(let i=0;i<n;i+=3){
    const a=src[i],b=src[i+1],c=src[i+2],rigid=gear[a];
    if(rigid==null||rigid!==gear[b]||rigid!==gear[c])return null;
    weapon+=rigid;
    if(out&&!!rigid!==(probe==='astridGear')){
      out[k++]=a;out[k++]=b;out[k++]=c;
    }
  }
  // Keep the vertex buffers, shader bits, skeleton and original bounds.
  // As in actor-overview.js, only this private index buffer is ours.
  if(g.morphTargetCount&&weapon>0&&weapon<n/3)return null;
  const reduced=k>0&&k<n?new Geometry3D({attributes:g.attributes,indices:out.slice(0,k),
    bounds3D:g.bounds3D,dynamic:true,extraBits:g.extraBits}):null;
  return {weapon,armor:n/3-weapon,reduced};
}

export function astrid177(probe){
  const cache=new WeakMap(),owned=[];
  function classify(mesh){
    // Both Astrid 86 and MAX use these two finish() bits in K2.
    // Hair, skin, cloth, eyes and future attachments stay intact.
    if(!mesh.material.extraBits?.some(b=>b.name==='alea05metal'||b.name==='alea05leather'))return;
    const g=mesh.geometry;
    if(!cache.has(g)){
      const split=partition(g,probe);
      if(split?.reduced)owned.push(split.reduced);
      cache.set(g,split);
    }
    return cache.get(g);
  }
  function destroy(){
    for(const g of owned){
      const buffer=g.indexBuffer;
      g.destroy(false);
      buffer.destroy();
    }
    owned.length=0;
  }
  return {classify,destroy};
}
