import {skinRenderer} from './skin-renderer.js';
import {binary,unpack} from './magic-data.js';

// Bystrid 33.5. Local axes in metres, three rows per joint. Each vertex
// retains up to four influences. Sample only the palette on the CPU.
export function lyraModel(bytes){
  const {info,take}=binary(bytes,0x34304c59);
  const {count,n,num,loops}=info,step=n*12;
  const attributes=[take(Int16Array,count*3),take(Int8Array,count*3),
    take(Uint8Array,count*3),take(Uint8Array,count*4),take(Uint8Array,count*4)];
  const faces=take(Uint16Array,num);
  const frames=Object.values(loops).reduce((sum,c)=>sum+c[1]+1,0);
  const packed=take(Int16Array,step*frames);
  for(let i=step;i<packed.length;i++)packed[i]+=packed[i-step];
  const palette=new Float32Array(step);
  function sample(name,t){
    const [start,last,duration]=loops[name];
    const x=Math.min(last,Math.max(0,t/duration*last)),f=Math.min(last-1,Math.floor(x)),w=x-f;
    const a=step*(start+f);
    for(let i=0;i<step;i++)palette[i]=(packed[a+i]*(1-w)+packed[a+step+i]*w)/5400;
    return palette;
  }
  return {info,attributes,faces,sample};
}

export async function loadLyra(){
  const rig=lyraModel(await unpack(new URL('./lyra-40.bin',import.meta.url)));
  return skinRenderer(rig,3.1);
}
