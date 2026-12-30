import {skinRenderer} from './skin-renderer.js';
import {binary,unpack} from './magic-data.js';
import {lyraWalk,lyraStance} from './lyra-walk.js';
import {lyraDefence,lyraFalter} from './lyra-defence.js';

// Bystrid 33.5. Local axes in metres, three rows per joint. Each vertex
// retains up to four influences. Sample only the palette on the CPU.
// Lyra 40 joints 6..26 are the eyes, head, hood and temple strands.
// Rotate the whole group about the top of the neck in model space. This
// leaves the camera, feet, casting hand and staff anchors untouched.
function lookUp(m,radians){
  const at=k=>{
    const i=8*12+k*4;
    return m[i]*(-.0164)+m[i+1]*(-.0132)+m[i+2]*1.49+m[i+3];
  };
  const y=at(1),z=at(2),c=Math.cos(radians),s=Math.sin(radians);
  for(let j=6;j<=26;j++){
    const i=j*12;
    for(let k=i+4;k<i+8;k++){
      const a=m[k],b=m[k+4];
      m[k]=c*a+s*b;m[k+4]=c*b-s*a;
    }
    m[i+7]+=y-c*y-s*z;
    m[i+11]+=z-c*z+s*y;
  }
}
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
  function sample(name,t,{gaze=0,gait,mirror=false,ground,preparation,staffDefence,brace,failure}={}){
    const [start,last,duration]=loops[name];
    const x=Math.min(last,Math.max(0,t/duration*last)),f=Math.min(last-1,Math.floor(x)),w=x-f;
    const a=step*(start+f);
    for(let i=0;i<step;i++)palette[i]=(packed[a+i]*(1-w)+packed[a+step+i]*w)/5400;
    if(name==='idle'&&gait?.weight>0){
      lyraWalk(palette,gait,mirror);
      gaze+=.082*gait.weight;
    }
    if(name==='idle'&&!gait&&!preparation&&(staffDefence||brace))lyraDefence(palette,staffDefence,brace);
    if(name==='fire'&&failure)lyraFalter(palette,failure);
    if(gaze>0)lookUp(palette,gaze);
    // MA01C replaces the clip with its own stance after this sample.
    if(ground&&!preparation)lyraStance(palette,ground);
    return palette;
  }
  return {info,attributes,faces,sample};
}

export async function loadLyra(){
  const rig=lyraModel(await unpack(new URL('./lyra-40.bin',import.meta.url)));
  return skinRenderer(rig,3.1);
}
