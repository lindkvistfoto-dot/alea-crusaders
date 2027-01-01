import {hitMask} from './hit-zone-pulse.js';

export const JOINTS=76, FRAMES=193, STRIDE=JOINTS*12;
export const layers={
  skin:[.6,0], eyes:[.57,0], hair:[.55,.02], cloth:[.8,0], leather:[.58,.01],
  metal:[.36,.63], gold:[.32,.75], blade:[.27,.68],
  wood:[.63,0], rim:[.34,.71], boss:[.35,.61]
};
const linear=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);

export const markedSurface=name=>!['cornea','wood','rim','boss','blade'].includes(name);

// Version 86 and Film share this binary layout. The worker and the
// synchronous fallback both produce a plain transferable packet.
export function decodeAstrid86(bytes,film){
  const view=new DataView(bytes);
  const size=view.getUint32(4,true);
  if(view.getUint32(0,true)!==0x31363841||size>4096||size%4)throw Error('Astrid 86 format');
  const spec=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,8,size)));
  if(!Array.isArray(spec)||spec.length!==Object.keys(layers).length)throw Error('Astrid 86 surfaces');
  let at=8+size;
  const delta=new Int16Array(bytes,at,STRIDE*FRAMES);
  at+=delta.byteLength;
  const motion=new Float32Array(delta.length);
  for(let i=0;i<delta.length;i++){
    motion[i]=(i<STRIDE?0:motion[i-STRIDE])+delta[i]/8192;
    if(Math.abs(motion[i])>=4)throw Error('Astrid 86 motion');
  }
  const groups=new Map(),boxes=new Map();
  for(const [name,n,total,len] of spec){
    if(!Object.hasOwn(layers,name)||groups.has(name)||![n,total,len].every(Number.isSafeInteger)||
       n<1||n>65535||total<3||total>600000||total%3||len<total||len>4*total){
      throw Error('Astrid 86 geometry');
    }
    const a=new Uint8Array(bytes,at,n*20),b=new Int8Array(bytes,at,n*20);
    at+=a.byteLength;
    const positions=new Float32Array(n*3),normals=new Float32Array(n*3);
    const colors=new Float32Array(n*4),joints=new Uint8Array(n*4),weights=new Float32Array(n*4);
    // Scan the rounded float32 coordinates once for both cameras.
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0,p=0,k=0;i<n;i++,p+=3,k+=4){
      for(let d=0;d<3;d++){
        positions[p+d]=(a[i+2*d*n]+256*b[i+(2*d+1)*n])*.0001;
        min[d]=Math.min(min[d],positions[p+d]);
        max[d]=Math.max(max[d],positions[p+d]);
        normals[p+d]=b[i+(6+d)*n]/127;
        colors[k+d]=linear[a[i+(9+d)*n]];
      }
      colors[k+3]=1;
      const sum=a[i+16*n]+a[i+17*n]+a[i+18*n]+a[i+19*n];
      if(!sum)throw Error('Astrid 86 weights');
      for(let d=0;d<4;d++){
        if(a[i+(12+d)*n]>=JOINTS)throw Error('Astrid 86 binding');
        joints[k+d]=a[i+(12+d)*n];
        weights[k+d]=a[i+(16+d)*n]/sum;
      }
    }
    // Zig-zag delta: the first index refers to the previous face's start.
    // Every local index fits 16 bits. Keep odd lengths aligned here
    // or Geometry3D would expand each one separately in both cameras.
    const stream=new Uint8Array(bytes,at,len);
    const indices=total%2?new Uint32Array(total):new Uint16Array(total);
    at+=len;
    let pos=0,base=0;
    for(let i=0;i<total;i++){
      let x=0,shift=0,byte;
      do{
        if(pos>=len||shift>14)throw Error('Astrid 86 indices');
        byte=stream[pos++];x|=(byte&127)<<shift;shift+=7;
      }while(byte&128);
      const value=(i%3?indices[i-1]:base)+((x>>>1)^-(x&1));
      if(value<0||value>=n)throw Error('Astrid 86 face');
      indices[i]=value;
      if(!(i%3))base=value;
    }
    if(pos!==len)throw Error('Astrid 86 index length');
    const data={positions,normals,colors,joints,weights,indices};
    if(film&&markedSurface(name))data.colors1=hitMask('astrid',data);
    groups.set(name,data);
    boxes.set(name,{min,max});
  }
  if(at!==bytes.byteLength)throw Error('Astrid 86 payload');
  return {motion,groups,boxes};
}
