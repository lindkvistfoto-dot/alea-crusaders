// MAX transports independent gzip streams. Byte planes preserve the
// Blender positions at float32 precision. A gzip split never removes a face.
const colorsLut=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);
export function unpackMaxSurface(bytes,model='astrid'){
  const jointCount=model==='lyra'?160:model==='evalin'?68:76;
  function check(ok){
    if(!ok)throw Error('Skadad modell för '+(model==='lyra'?'Lyra':model==='evalin'?'Evalin':'Astrid')+' MAX');
  }
  const view=new DataView(bytes);
  check(view.byteLength>=8&&view.getUint32(0,false)===0x4139344d);
  const size=view.getUint32(4,true);
  check(size>0&&size<=bytes.byteLength-8);
  const specs=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,8,size)));
  check(Array.isArray(specs)&&specs.length);
  let at=8+size;
  function planes(count,Type,width,packed=width){
    const stride=Type.BYTES_PER_ELEMENT*width,sz=count*stride;
    check(sz>0&&sz<=bytes.byteLength-at);
    const v=new Type(count*packed),out=new Uint8Array(v.buffer),input=new Uint8Array(bytes,at,sz);
    const step=Type.BYTES_PER_ELEMENT*packed;
    for(let i=0,pos=0;i<stride;i++)for(let k=i;k<out.length;k+=step)out[k]=input[pos++];
    at+=sz;
    return v;
  }
  function vector(n,scale){
    const values=planes(n,Int16Array,3);
    const result=new Float32Array(values.length);
    for(let i=0;i<values.length;i++)result[i]=values[i]*scale;
    return result;
  }
  const groups=[];
  for(const [[name,roughness,metallic],n,count,len,targets] of specs){
    check(typeof name==='string'&&Number.isFinite(roughness+metallic)&&Array.isArray(targets));
    check([n,count,len].every(Number.isSafeInteger)&&count>0&&count%3===0&&len>=count);
    // The packer already writes signed normalized 16-bit normals. Pixi
    // feeds them to the shader as floats, without a second quantization.
    // Morph deltas below have their own scales and still need expansion.
    const positions=planes(n,Float32Array,3),normalData=planes(n,Int16Array,3,4);
    check(!normalData.includes(-32768));
    const normals={format:'snorm16x4',buffer:{data:normalData}};
    const rgb=planes(n,Uint8Array,3),joints=planes(n,Uint8Array,4),w=planes(n,Uint16Array,4);
    const colors=new Float32Array(4*n);
    let rigid=true;
    for(let i=0,p=0,k=0;i<n;i++,p+=3,k+=4){
      check(Number.isFinite(positions[p]+positions[p+1]+positions[p+2]));
      for(let d=0;d<3;d++)colors[k+d]=colorsLut[rgb[p+d]];
      colors[k+3]=1;
      check(joints[k]<jointCount&&joints[k+1]<jointCount&&joints[k+2]<jointCount&&joints[k+3]<jointCount);
      if(w[k+1]||w[k+2]||w[k+3])rigid=false;
    }
    // A wholly rigid surface has exactly [1,0,0,0] after normalization.
    // For blended skin the packed sums can differ, so preserve w / sum.
    const weights=rigid?new Uint8Array(4*n):new Float32Array(4*n);
    for(let k=0;k<w.length;k+=4){
      const sum=w[k]+w[k+1]+w[k+2]+w[k+3];
      check(sum>0);
      if(rigid)weights[k]=255;
      else for(let d=k;d<k+4;d++)weights[d]=w[d]/sum;
    }
    check(at+len<=bytes.byteLength);
    const stream=new Uint8Array(bytes,at,len),indices=n<65536?new Uint16Array(count):new Uint32Array(count);
    let pos=0,base=0;
    for(let i=0;i<count;i++){
      let x=0,shift=0,byte;
      do{
        check(pos<len&&shift<=28);
        byte=stream[pos++];x|=(byte&127)<<shift;shift+=7;
      }while(byte&128);
      const value=(i%3?indices[i-1]:base)+((x>>>1)^-(x&1));
      check(value>=0&&value<n);
      indices[i]=value;
      if(!(i%3))base=value;
    }
    check(pos===len);
    at+=len;
    const attributes={positions,normals,colors,joints,weights,indices};
    if(targets.length)attributes.morphTargets=targets.map(([key,s,t])=>{
      check(typeof key==='string'&&s>0&&Number.isFinite(s)&&(t===undefined||t>0&&Number.isFinite(t)));
      const target={positions:vector(n,s)};
      if(t!==undefined)target.normals=vector(n,t);
      return target;
    });
    groups.push([name,attributes,{roughness,metallic,keys:targets.map(t=>t[0])}]);
  }
  check(at===bytes.byteLength);
  return groups;
}

export function unpackMaxMotion(buffer){
  function check(ok){if(!ok)throw Error('Skadad modell för Astrid MAX');}
  check(buffer.byteLength===193*76*12*4);
  const motion=new Float32Array(buffer);
  check(motion.every(Number.isFinite));
  return motion;
}
