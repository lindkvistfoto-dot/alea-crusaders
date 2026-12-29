import {binary} from './magic-data.js';

export function decodeElement(bytes){
  const {info,take}=binary(bytes,0x34314658),{count:n,num}=info;
  const xyz=take(Int16Array,n*3),normal=take(Int8Array,n*3),color=take(Uint8Array,n*3);
  const bones=take(Uint8Array,n*4),weights=take(Uint8Array,n*4);
  const delta=take(Int16Array,num),faces=new Uint32Array(num),v=new Float32Array(n*17);
  let index=0;
  for(let i=0;i<num;i++)faces[i]=index=(index+delta[i])&65535;
  for(let i=0;i<n;i++){
    const a=17*i,b=3*i,c=4*i;
    for(let k=0;k<3;k++){
      if(i)xyz[b+k]+=xyz[b+k-3];
      v[a+k]=xyz[b+k]/13500;v[a+k+3]=normal[b+k]/125;v[a+k+6]=color[b+k]/255;
    }
    const sum=weights[c]+weights[c+1]+weights[c+2]+weights[c+3];
    for(let k=0;k<4;k++){
      v[a+9+k]=bones[c+k];v[a+13+k]=weights[c+k]/sum;
    }
  }
  return {spec:info,V:v,indices:faces};
}
