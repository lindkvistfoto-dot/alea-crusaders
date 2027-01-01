export const JOINTS=40,STRIDE=JOINTS*12,FRAMES=91;
const linear=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);
// Skelettvakt 04 is grouped by surface. Both weapon and shield contain
// iron AND cloth. Their vertex ranges exclude the hand and the vambrace.
export const surfaces=[
  {name:'bone',roughness:.51,metallic:0,ends:[46165]},
  {name:'iron',roughness:.36,metallic:.68,ends:[17587,23365,32025]},
  {name:'cloth',roughness:.65,metallic:0,ends:[19020,20093,22857]}
];
const slots=['body','weapon','shield'];

export function decodeGuard(bytes,mask,compact=false){
  const length=new DataView(bytes).getUint32(0,true);
  const [count,groups]=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,4,length)));
  if(count!==JOINTS||groups.length!==surfaces.length)throw Error('Skelettvakt 04 rig');
  let offset=4+length,vertex=0,triangles=0;
  const motion=new Float32Array(bytes.slice(offset,offset+4*STRIDE*FRAMES));
  offset+=motion.byteLength;
  const parts=[];
  for(const [index,surface] of surfaces.entries()){
    const [name,n,total,len]=groups[index];
    if(name!==surface.name||n!==surface.ends.at(-1)||!Number.isInteger(total)||total<3||
      total>516060||total%3||!Number.isInteger(len)||len<total||len>3*total)throw Error('Skelettvakt 04 mesh');
    const a=new Uint8Array(bytes,offset,n*20),b=new Int8Array(bytes,offset,n*20);
    offset+=a.byteLength;
    const positions=new Float32Array(n*3),normals=new Float32Array(n*3);
    const colors=new Float32Array(n*4),joints=new Uint8Array(n*4);
    // 04 has one full-strength joint per vertex. unorm8x4 represents it
    // exactly, including in the real-time rig before a MAX promotion.
    const weights=compact?new Uint8Array(n*4):new Float32Array(n*4);
    const amount=name==='bone'?.96:.89;
    for(let i=0,p=0,k=0;i<n;i++,p+=3,k+=4){
      const gain=mask?1-amount*(1-mask[vertex+i]/255)+.075*amount:1;
      for(let d=0;d<3;d++){
        positions[p+d]=(a[i+2*d*n]+256*b[i+(2*d+1)*n])*.0001;
        normals[p+d]=b[i+(6+d)*n]/127;
        colors[k+d]=linear[a[i+(9+d)*n]]*gain;
      }
      // Every vertex in this rig is rigidly attached to one joint.
      if(a[i+12*n]>=JOINTS||a[i+16*n]!==255)throw Error('Skelettvakt 04 skin');
      colors[k+3]=1;weights[k]=compact?255:1;
      joints[k]=a[i+12*n];
    }
    vertex+=n;
    // Keep every original triangle. The bone and cloth groups have odd
    // counts and need 32-bit indices for 4-byte aligned WebGPU uploads.
    const Index=compact&&n<=65535&&total%2===0?Uint16Array:Uint32Array;
    const stream=new Uint8Array(bytes,offset,len),indices=new Index(total);
    offset+=len;
    let pos=0,base=0;
    for(let i=0;i<total;i++){
      let x=0,shift=0,byte;
      do{
        if(pos>=len||shift>14)throw Error('Skelettvakt 04 indices');
        byte=stream[pos++];x|=(byte&127)<<shift;shift+=7;
      }while(byte&128);
      const value=(i%3?indices[i-1]:base)+((x>>>1)^-(x&1));
      if(value<0||value>=n)throw Error('Skelettvakt 04 face');
      indices[i]=value;
      if(!(i%3))base=value;
    }
    if(pos!==len)throw Error('Skelettvakt 04 index length');
    let first=0,start=0;
    for(const [part,end] of surface.ends.entries()){
      let stop=start;
      while(stop<total&&indices[stop]<end){
        if(indices[stop]<first)throw Error('Skelettvakt 04 part');
        indices[stop++]-=first;
      }
      if(stop===start||stop%3)throw Error('Skelettvakt 04 equipment');
      const faces=indices.subarray(start,stop);
      parts.push({surface:index,slot:slots[part],data:{
        positions:positions.subarray(first*3,end*3),normals:normals.subarray(first*3,end*3),
        colors:colors.subarray(first*4,end*4),joints:joints.subarray(first*4,end*4),
        weights:weights.subarray(first*4,end*4),
        indices:faces.byteLength%4||faces.byteOffset%4?new Uint32Array(faces):faces
      }});
      first=end;start=stop;
    }
    triangles+=total/3;
  }
  if(offset!==bytes.byteLength||triangles!==172020||mask&&vertex!==mask.length)throw Error('Skelettvakt 04 data');
  return {motion,parts,triangles};
}
