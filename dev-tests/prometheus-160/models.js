import {overviewMesh} from '../../features/map/prometheus/actor-reduce.js';

// Collapse one pair of adjacent spans at a time. Never bridge two fibres.
// Keep the original winding of both exporters and each strand's tips.
export function ribbons(src){
  if(src.length%6)return;
  const out=new src.constructor(src.length);
  let k=0;
  for(let i=0;i<src.length;){
    const a=src[i],reverse=src[i+1]!==a+1;
    const end=src[i+5];
    if(end<=a+1||src[i+(reverse?3:4)]!==a+1||src[i+(reverse?1:2)]!==end-1)return;
    const merge=i+11<src.length&&src[i+6]===end-1;
    const b=merge?src[i+11]-1:end-1;
    out[k++]=a;out[k++]=reverse?b:a+1;out[k++]=reverse?a+1:b;
    out[k++]=reverse?a+1:b;out[k++]=reverse?b:a+1;out[k++]=b+1;
    i+=merge?12:6;
  }
  return k<src.length?out.slice(0,k):undefined;
}

// Isolated test of the existing bounded reducer. A multi-weight vertex
// is never allowed to merge with a vertex driven by another skin.
export function feathers(g){
  const {positions:p,normals,indices,attributes:a}=g;
  const j=a.aJoints?.buffer.data,w=a.aWeights?.buffer.data;
  if(!j||!w||!p||!normals||j.length!==w.length||j.length*3!==p.length*4)return;
  const rigidJoints=new Uint32Array(j.length);
  for(let i=0;i<j.length;i+=4)rigidJoints[i]=w[i+1]||w[i+2]||w[i+3]?1000+i:j[i];
  return overviewMesh({positions:p,normals,indices,rigidJoints,limits:[.006]})[0];
}
