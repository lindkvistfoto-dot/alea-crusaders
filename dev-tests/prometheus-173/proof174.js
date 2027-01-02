import {proof177,proof178} from './warm177.js';
// Read only at deterministic poses *before* timing. Keep at most one
// reference set and one incoming pose. Only counters leave this module.
export const poses=[1000,10000,15400];
export function pixelDelta(a,b){
  if(!a||a.width!==b.width||a.height!==b.height||a.bytes.length!==b.bytes.length)return null;
  let changed=0,error=0,peak=0;
  for(let i=0;i<b.bytes.length;i+=4){
    let delta=0;
    for(let c=i;c<i+4;c++){
      const d=Math.abs(b.bytes[c]-a.bytes[c]);
      delta=Math.max(delta,d);error+=d;
    }
    if(delta)changed++;
    peak=Math.max(peak,delta);
  }
  return {changed,total:b.width*b.height,mae:error/b.bytes.length,peak};
}
function read(canvas,edge){
  const copy=document.createElement('canvas');
  const width=copy.width=edge??canvas.width,height=copy.height=edge??canvas.height;
  try{
    const ctx=copy.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(canvas,0,0,width,height);
    const bytes=ctx.getImageData(0,0,width,height).data;
    if(!new Uint32Array(bytes.buffer).some((n,i,a)=>n!==a[0]))throw Error('Tom bild');
    return {width,height,bytes};
  }finally{copy.width=copy.height=0;}
}
export function proof174(test,reference,capture=read){
  const {part,key,id,dual}=test;
  const hero=test.study==='hero178',lens=hero||test.study==='lens177';
  const required=hero?proof178:lens?proof177:poses;
  const matrix=test.study==='hybrid176'&&part==='G';
  const resolution=test.study==='maxPair'||matrix;
  if(!lens&&!resolution&&test.study!=='hybrid176'&&!'BFGHJ'.includes(part))return {};
  const referencePass=key==='reference',samples=[];
  const normalize=part==='B'&&!lens&&test.study!=='hybrid176'?1014:undefined;
  const baseId=reference.id;
  const next={};
  let failed=false;
  function proof(t,scenes,data){
    if(!required.includes(t))return;
    if(scenes.length!==(dual?2:1)){failed=true;return;}
    for(const [camera,{canvas}] of scenes.entries()){
      const k=t+'-'+camera;
      try{
        // For the raster and profile matrices check for a non-blank picture. Avoid retaining large pixel buffers.
        const shot=capture(canvas,resolution?64:normalize);
        const delta=pixelDelta(reference[k],shot);
        if(referencePass&&!resolution)next[k]=shot;
        samples.push({t,camera:camera+1,width:canvas.width,height:canvas.height,
          triangles:camera?data.lensTriangles:data.triangles,sun:camera?data.lensSun:data.sun,delta});
      }catch{failed=true;}
    }
  }
  function finish(){
    const valid=!failed&&samples.length===required.length*(dual?2:1);
    const compared=valid&&samples.every(p=>p.delta?.total>0);
    if(referencePass&&!resolution){
      for(const k of Object.keys(reference))delete reference[k];
      if(valid)Object.assign(reference,next,{id});
    }
    return {baseId,valid,samples,normalized:normalize,
      identical:compared?samples.every(p=>!p.delta.changed):null};
  }
  return {proof,finish};
}
