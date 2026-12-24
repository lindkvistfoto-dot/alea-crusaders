// Every sample of each Blender curve is retained. The fourth position
// component is the signed radius. Expand the two edges in the camera/light
// plane in each pass so a strand never turns edge-on during an orbit.
import {Box,Container3D,Geometry3D,Material3D,Matrix4,Mesh3D,Quaternion,Vector3} from '@pixi/3d';
import {Buffer as PixiBuffer,BufferUsage} from 'pixi.js';
import {finish} from './pixi-surfaces.js';

const ribbon={
  name:'astrid94Fiber',level:'shape',
  gl:{vertex:{afterTransform:`
    vec3 fiberView = vec3(uViewMatrix[0][2],uViewMatrix[1][2],uViewMatrix[2][2]);
    vec3 fiberTangent = normalize(worldNormal);
    vec3 fiberAcross = cross(fiberTangent,fiberView);
    fiberAcross *= inversesqrt(max(1e-8,dot(fiberAcross,fiberAcross)));
    vec3 fiberOffset = fiberAcross * aPosition.w;
    worldPosition += vec4(fiberOffset,0.0);
    gl_Position = uViewProjectionMatrix * worldPosition;
    vec3 radial = modelMatrix3 * (position.xyz-vec3(0.005,min(1.59,position.y),0.058));
    radial *= inversesqrt(max(1e-8,dot(radial,radial)));
    worldNormal = normalize(radial + 0.67*cross(fiberAcross,fiberTangent));
  `}},
  gpu:{vertex:{afterTransform:`
    let fiberView = vec3<f32>(camera.uViewMatrix[0][2],camera.uViewMatrix[1][2],camera.uViewMatrix[2][2]);
    let fiberTangent = normalize(worldNormal);
    var fiberAcross = cross(fiberTangent,fiberView);
    fiberAcross *= inverseSqrt(max(1e-8,dot(fiberAcross,fiberAcross)));
    let fiberOffset = fiberAcross * input.aPosition.w;
    worldPosition += vec4<f32>(fiberOffset,0.0);
    clipPosition = camera.uViewProjectionMatrix * worldPosition;
    var radial = modelMatrix3 * (position.xyz-vec3<f32>(0.005,min(1.59,position.y),0.058));
    radial *= inverseSqrt(max(1e-8,dot(radial,radial)));
    worldNormal = normalize(radial + 0.67*cross(fiberAcross,fiberTangent));
  `}}
};
const controls=['focus','eyes','recovery','blink'];
const identityJoint=67;

function checked(ok){
  if(!ok)throw Error('Astrid MAX hair data');
}

// Mesh destruction releases each geometry's buffers. Keep an immutable
// index buffer alive until the last strip with this exact layout leaves.
class RibbonIndices extends PixiBuffer{
  owners=0;
  destroy(){
    if(this.owners>0&&--this.owners===0)super.destroy();
  }
}

// Small typed arrays per HTTP chunk. No JS objects per vertex, no duplicated
// skin weights: all strands are rigid children of the portrait attachment.
export function decodeHair(bytes,layouts){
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
  const center=read(Int32Array,3),radius=read(Uint16Array,1),tint=read(Uint8Array,3);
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
  const positions=new Float32Array(count*8),normals=new Int8Array(count*6),colors=new Uint8Array(count*8);
  // The full ordered list of curve lengths determines every triangle.
  const key=layouts&&Number(!!kind||!!tracks.length)+':'+lengths.join(',');
  let shared=layouts?.get(key);
  const indices=shared?null:new (count*2<=65536?Uint16Array:Uint32Array)((count-curves)*6);
  let left=Infinity,top=Infinity,back=Infinity,right=-Infinity,bottom=-Infinity,front=-Infinity;
  let index=0,first=0;
  for(const length of lengths){
    const last=first+length-1;
    for(let j=first;j<=last;j++){
      const i=j*3,p=j*8,n=j*6;
      const a=i-(j>first?3:0),b=i+(j<last?3:0);
      const dx=center[b]-center[a],dy=center[b+1]-center[a+1],dz=center[b+2]-center[a+2];
      const len=Math.sqrt(dx*dx+dy*dy+dz*dz),scale=len?127/len:0;
      normals[n]=normals[n+3]=Math.round(dx*scale);
      normals[n+1]=normals[n+4]=len?Math.round(dy*scale):127;
      normals[n+2]=normals[n+5]=Math.round(dz*scale);
      const x=center[i]*1e-6,y=center[i+1]*1e-6,z=center[i+2]*1e-6,r=radius[j]*1e-8;
      left=Math.min(left,x-r);top=Math.min(top,y-r);back=Math.min(back,z-r);
      right=Math.max(right,x+r);bottom=Math.max(bottom,y+r);front=Math.max(front,z+r);
      positions[p]=positions[p+4]=x;
      positions[p+1]=positions[p+5]=y;
      positions[p+2]=positions[p+6]=z;
      positions[p+3]=-r;positions[p+7]=r;
      colors[p]=colors[p+4]=tint[i];
      colors[p+1]=colors[p+5]=tint[i+1];
      colors[p+2]=colors[p+6]=tint[i+2];
      colors[p+3]=colors[p+7]=255;
      if(indices&&j!==last){
        const v=2*j;
        indices[index++]=v;indices[index++]=v+2;indices[index++]=v+1;
        indices[index++]=v+1;indices[index++]=v+2;indices[index++]=v+3;
      }
    }
    first=last+1;
  }
  const bounds3D=new Box(new Vector3(left,top,back),new Vector3(right,bottom,front));
  if(layouts&&!shared){
    shared=new RibbonIndices({data:indices,usage:BufferUsage.INDEX|BufferUsage.COPY_DST});
    layouts.set(key,shared);
    shared.once('destroy',()=>layouts.delete(key));
  }
  return {positions,normals,colors,indices:shared??indices,bounds3D,kind,tracks,morphTargets};
}

// P82's Blender Geometry Nodes sum the animated anchor, length and tip
// vectors weighted at every point. A point belongs to at most one mask.
// Keep these immutable weights on the GPU and update just the vectors.
const swayBits=new Map();
function motionBit(groups){
  if(swayBits.has(groups))return swayBits.get(groups);
  const material={};
  let code='';
  for(let i=0;i<groups;i++){
    for(let j=0;j<3;j++)material['fiber'+i+'v'+j]='vec4<f32>';
    const terms=['x','y','z'].map((axis,j)=>'material.fiber'+i+'v'+j+'.xyz * mask94.'+axis);
    code+='if(abs(mask94.w*65535.0-'+i+'.0)<0.5){position += vec4('+terms.join(' + ')+',0.0);}';
  }
  const bit={
    name:'alea94Sway'+groups,level:'shape',attributes:{aColor1:'unorm16x4'},bindings:{material},
    gl:{vertex:{beforeTransform:'vec4 mask94=aColor1;'+code}},
    gpu:{vertex:{beforeTransform:'let mask94=input.aColor1;'+code.replaceAll('vec4(','vec4<f32>(')}}
  };
  swayBits.set(groups,bit);
  return bit;
}

function motionPacket(bytes){
  const v=new DataView(bytes);
  checked(bytes.byteLength>=12);
  const count=v.getUint32(4,true),groups=v.getUint32(8,true);
  checked([1,2,4].includes(groups)&&count>1&&bytes.byteLength===12+groups*193*36+count*8);
  const tracks=new Float32Array(bytes,12,groups*193*9);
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

function displacement(material,{groups,tracks}){
  const vectors=[];
  for(let i=0;i<groups;i++)for(let j=0;j<3;j++)vectors.push(material.data['fiber'+i+'v'+j]);
  let last;
  return frame=>{
    if(frame===last)return;
    last=frame;
    const t=Math.max(0,Math.min(192,frame-1)),base=Math.min(191,Math.floor(t)),f=t-base;
    const stride=groups*9;
    for(let i=0,k=base*stride;i<vectors.length;i++){
      const vector=vectors[i];
      for(let j=0;j<3;j++,k++)vector[j]=tracks[k]+f*(tracks[k+stride]-tracks[k]);
    }
    material.update();
  };
}

// Orthographic phone overview only. Keep both ends of each strand, its
// original radii, tangents, wind masks and every strand of brows and lashes.
// The full buffer remains available immediately for zoom and close-ups.
export function overviewIndices(lengths,Type){
  let count=0;
  for(const n of lengths)count+=Math.ceil((n-1)/(n>=32?3:1));
  const indices=new Type(count*6);
  let first=0,k=0;
  for(const n of lengths){
    const last=first+n-1,step=n>=32?3:1;
    for(let i=first;i<last;i+=step){
      const a=i*2,b=Math.min(last,i+step)*2;
      indices[k++]=a;indices[k++]=b;indices[k++]=a+1;
      indices[k++]=a+1;indices[k++]=b;indices[k++]=b+1;
    }
    first+=n;
  }
  return indices;
}

export function maxHair(node,mobile=false){
  const root=node.addChild(new Container3D()),matrix=new Matrix4(),rotation=new Quaternion();
  const deform=[],motions=[],layouts=new Map();
  const variants=new Map();
  let pending,compact=false;
  function detail(rect){
    if(!variants.size)return;
    const c=rect.cam;
    const next=!!c?.ortho&&c.mode==='map'&&c.k*rect.h/c.ch<=(compact?112:96);
    if(next===compact)return;
    compact=next;
    for(const [buffer,{full,overview}] of variants)buffer.data=compact?overview:full;
  }
  function add(bytes){
    if(bytes.byteLength>=4&&new DataView(bytes).getUint32(0,false)===0x4d543934){
      checked(!pending);
      pending=motionPacket(bytes);
      return;
    }
    const sway=pending;
    pending=null;
    const {positions,normals,colors,indices,bounds3D,kind,tracks,morphTargets}=decodeHair(bytes,layouts);
    if(sway)checked(sway.weights.length===positions.length&&!kind);
    const bits=kind?[]:[finish('astrid',{name:'hair',metallic:0},true)];
    if(sway)bits.push(motionBit(sway.groups));
    // Keep arrays in dedicated GPU buffers. A second full-size geometry atlas
    // would otherwise retain a duplicate of millions of strands' vertices.
    const geometry=new Geometry3D({
      positions:{format:'float32x4',buffer:{data:positions}},normals,colors,colors1:sway?.weights,indices,bounds3D,
      morphTargets,extraBits:[ribbon],dynamic:true,interleave:false,quantizeNormals:false
    });
    indices.owners++;
    if(mobile&&!kind&&!tracks.length&&!variants.has(indices)){
      const lengths=new Uint16Array(bytes,16,new DataView(bytes).getUint32(4,true));
      const full=indices.data,overview=overviewIndices(lengths,full.constructor);
      if(overview.length<full.length)variants.set(indices,{full,overview});
    }
    const material=new Material3D({
      roughness:[.37,.49,.42][kind],metallic:0,baseColor:0xffffff,vertexColors:true,
      extraBits:bits
    });
    material.state.culling=false;
    if(sway)motions.push(displacement(material,sway));
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:true,receiveShadow:true}));
    if(tracks.length)deform.push({mesh,tracks});
    return mesh;
  }
  function pose(palette,expression,frame=1){
    const k=identityJoint*16;
    matrix.elements.set(palette.subarray(k,k+16));
    root.position.set(palette[k+12],palette[k+13],palette[k+14]);
    root.quaternion=rotation.setFromRotationMatrix(matrix).normalize();
    for(const move of motions)move(frame);
    for(const {mesh,tracks} of deform){
      for(let i=0;i<tracks.length;i++)mesh.weights[i]=expression?.[tracks[i]]??0;
    }
  }
  return {add,pose,detail};
}
