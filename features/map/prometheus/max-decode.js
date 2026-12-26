// Plain transferable model data only. This module also runs in a dedicated
// worker and must not import Pixi or access the renderer.
import {unpackMaxSurface} from './max-mesh.js';
import {hitMask} from './hit-zone-pulse.js';

const controls=['focus','eyes','recovery','blink'];

export function checked(ok){
  if(!ok)throw Error('Astrid MAX hair data');
}

// Small typed arrays per HTTP chunk. No JS objects per vertex, no duplicated
// skin weights: all strands are rigid children of the portrait attachment.
export function decodeStrip(bytes,layouts,packed=false){
  checked(bytes.byteLength>=16);
  const view=new DataView(bytes);
  const curves=view.getUint32(4,true),count=view.getUint32(8,true);
  const mask=view.getUint8(12),kind=view.getUint8(13);
  checked(view.getUint32(0,true)===0x31343948&&curves&&count>=2*curves&&mask<16&&kind<=2);
  const tracks=controls.filter((_,i)=>mask&(1<<i));
  checked(bytes.byteLength===16+curves*2+count*(17+tracks.length*6));
  const lengths=new Uint16Array(bytes,16,curves);
  let total=0;
  for(const n of lengths){checked(n>=2);total+=n;}
  checked(total===count);
  let offset=16+curves*2;
  function read(Type,dim){
    const data=new Type(count*dim),out=new Uint8Array(data.buffer),stride=dim*Type.BYTES_PER_ELEMENT;
    const input=new Uint8Array(bytes,offset,out.length);
    for(let i=0,j=0;i<stride;i++)for(let k=i;k<out.length;k+=stride)out[k]=input[j++];
    offset+=input.length;
    return data;
  }
  const center=read(Int32Array,3);
  const radius=new Uint8Array(bytes,offset,count*2),tint=new Uint8Array(bytes,offset+count*2,count*3);
  offset+=count*5;
  // Brows and lashes use the same GPU morph pass as the face. Both edges
  // follow the original control point. Never morph the signed radius (w).
  const morphTargets=tracks.map(()=>{
    const delta=read(Int16Array,3),positions=new Float32Array(count*6);
    for(let i=0,j=0;i<delta.length;i+=3,j+=6){
      for(let d=0;d<3;d++)positions[j+d]=positions[j+d+3]=delta[i+d]*1e-6;
    }
    return {positions};
  });
  for(let pass=0;pass<2;pass++)for(let i=3;i<center.length;i++)center[i]+=center[i-3];
  // The GPU needs snorm8x4. Write the zero padding directly, saving a
  // second allocation and conversion for every strand on the main thread.
  const width=packed?4:3;
  const positions=new Float32Array(count*8),normals=new Int8Array(count*2*width),colors=new Uint8Array(count*8);
  // The full ordered list of curve lengths determines every triangle.
  const key=layouts&&Number(!!kind||!!tracks.length)+':'+lengths.join(',');
  const shared=layouts?.has(key);
  const indices=shared?null:new (count*2<=65536?Uint16Array:Uint32Array)((count-curves)*6);
  let left=Infinity,top=Infinity,back=Infinity,right=-Infinity,bottom=-Infinity,front=-Infinity;
  let index=0,first=0;
  for(const length of lengths){
    const last=first+length-1;
    for(let j=first;j<=last;j++){
      const i=j*3,p=j*8,n=j*2*width;
      const a=i-(j>first?3:0),b=i+(j<last?3:0);
      const dx=center[b]-center[a],dy=center[b+1]-center[a+1],dz=center[b+2]-center[a+2];
      const len=Math.sqrt(dx*dx+dy*dy+dz*dz),scale=len?127/len:0;
      normals[n]=normals[n+width]=Math.round(dx*scale);
      normals[n+1]=normals[n+width+1]=len?Math.round(dy*scale):127;
      normals[n+2]=normals[n+width+2]=Math.round(dz*scale);
      const x=center[i]*1e-6,y=center[i+1]*1e-6,z=center[i+2]*1e-6,r=(radius[j]+256*radius[j+count])*1e-8;
      left=Math.min(left,x-r);top=Math.min(top,y-r);back=Math.min(back,z-r);
      right=Math.max(right,x+r);bottom=Math.max(bottom,y+r);front=Math.max(front,z+r);
      positions[p]=positions[p+4]=x;
      positions[p+1]=positions[p+5]=y;
      positions[p+2]=positions[p+6]=z;
      positions[p+3]=-r;positions[p+7]=r;
      colors[p]=colors[p+4]=tint[j];
      colors[p+1]=colors[p+5]=tint[j+count];
      colors[p+2]=colors[p+6]=tint[j+2*count];
      colors[p+3]=colors[p+7]=255;
      if(indices&&j!==last){
        const v=2*j;
        indices[index++]=v;indices[index++]=v+2;indices[index++]=v+1;
        indices[index++]=v+1;indices[index++]=v+2;indices[index++]=v+3;
      }
    }
    first=last+1;
  }
  const bounds=[left,top,back,right,bottom,front];
  return {positions,normals,colors,indices,key,bounds,kind,tracks,morphTargets,lengths:lengths.slice()};
}

function motionPacket(bytes){
  const v=new DataView(bytes);
  checked(bytes.byteLength>=12);
  const count=v.getUint32(4,true),groups=v.getUint32(8,true);
  checked([1,2,4].includes(groups)&&count>1&&bytes.byteLength===12+groups*193*36+count*8);
  // A view would retain the large per-vertex controls throughout the
  // animation. Only the small track and final GPU weights must survive.
  const tracks=new Float32Array(bytes,12,groups*193*9).slice();
  checked(tracks.every(Number.isFinite));
  const controls=new Uint8Array(bytes,12+tracks.byteLength);
  const weights=new Uint16Array(count*8);
  for(let i=0;i<count;i++){
    for(let j=0;j<4;j++){
      const n=i+2*j*count,value=controls[n]+256*controls[n+count];
      weights[8*i+j]=weights[8*i+j+4]=value;
    }
    checked(weights[8*i+3]<groups);
  }
  return {weights,groups,tracks};
}


export function decodeMaxPart(bytes,hair,layouts,model='astrid'){
  if(hair){
    if(bytes.byteLength>=4&&new DataView(bytes).getUint32(0,false)===0x4d543934){
      return {motion:motionPacket(bytes)};
    }
    const strip=decodeStrip(bytes,layouts,true);
    layouts.add(strip.key);
    return strip;
  }
  const groups=unpackMaxSurface(bytes,model);
  for(const [name,attributes] of groups){
    if(!['cornea','wood','rim','boss','blade'].includes(name))attributes.colors1=hitMask(model,attributes);
  }
  return groups;
}
