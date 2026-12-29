// Every sample of each Blender curve is retained. The fourth position
// component is the signed radius. Expand the two edges in the camera/light
// plane in each pass so a strand never turns edge-on during an orbit.
import {Box,Container3D,Geometry3D,Material3D,Matrix4,Mesh3D,Quaternion,Vector3} from '@pixi/3d';
import {Buffer as PixiBuffer,BufferUsage} from 'pixi.js';
import {hairLevel} from './max-hair-curves.js';
import {finish} from './pixi-surfaces.js';
import {checked,decodeStrip,decodeMaxPart} from './max-decode.js';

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
const identityJoint=67;

// Mesh destruction releases each geometry's buffers. Keep an immutable
// index buffer alive until the last strip with this exact layout leaves.
class RibbonIndices extends PixiBuffer{
  owners=0;
  destroy(){
    if(this.owners>0&&--this.owners===0)super.destroy();
  }
}

function materialize(strip,layouts){
  const {key,bounds:[left,top,back,right,bottom,front],indices}=strip;
  let shared=layouts?.get(key);
  const bounds3D=new Box(new Vector3(left,top,back),new Vector3(right,bottom,front));
  if(layouts&&!shared){
    shared=new RibbonIndices({data:indices,usage:BufferUsage.INDEX|BufferUsage.COPY_DST});
    layouts.set(key,shared);
    shared.once('destroy',()=>layouts.delete(key));
  }
  return {...strip,indices:shared??indices,bounds3D};
}

export function decodeHair(bytes,layouts){
  return materialize(decodeStrip(bytes,layouts),layouts);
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

export function maxHair(node,mobile=false,board=false,lens=false){
  const root=node.addChild(new Container3D()),matrix=new Matrix4(),rotation=new Quaternion();
  const deform=[],motions=[],layouts=new Map();
  const variants=new Map();
  const curves=new Map();
  let pending,compact=false,quality='full';
  function detail(rect){
    if(curves.size){
      const next=hairLevel(rect,node.position,quality);
      if(next===quality)return;
      quality=next;
      // The same mesh casts its original light-facing ribbon shadow.
      // Switch existing geometry without rebuilding any vertex data.
      for(const [mesh,levels] of curves)mesh.geometry=levels[next]??levels.full;
      return;
    }
    if(!variants.size)return;
    const c=rect.cam;
    const next=!!c?.ortho&&c.mode==='map'&&c.k*rect.h/c.ch<=(compact?112:96);
    if(next===compact)return;
    compact=next;
    for(const [buffer,{full,overview}] of variants)buffer.data=compact?overview:full;
  }
  function append(strip){
    if(strip.motion){
      checked(!pending);
      pending=strip.motion;
      return;
    }
    const sway=pending;
    pending=null;
    const {positions,normals,colors,indices,bounds3D,kind,tracks,morphTargets,lengths}=materialize(strip,layouts);
    if(sway)checked(sway.weights.length===positions.length&&!kind);
    // The local RibbonIndices owns its binding. Never mutate the decoded
    // strip arrays that the full-resolution second camera will also read.
    if(board&&!kind&&!tracks.length&&indices.owners===0){
      const reduced=overviewIndices(lengths,indices.data.constructor);
      if(reduced.length<indices.data.length)indices.data=reduced;
    }
    const bits=kind?[]:[finish('astrid',{name:'hair',metallic:0},true)];
    if(sway)bits.push(motionBit(sway.groups));
    // Keep arrays in dedicated GPU buffers. A second full-size geometry atlas
    // would otherwise retain a duplicate of millions of strands' vertices.
    const geometry=new Geometry3D({
      positions:{format:'float32x4',buffer:{data:positions}},
      normals:{format:'snorm8x4',buffer:{data:normals}},colors,colors1:sway?.weights,indices,bounds3D,
      morphTargets,extraBits:[ribbon],dynamic:true,interleave:false,quantizeNormals:false
    });
    indices.owners++;
    if(board&&!kind&&!tracks.length)geometry.overviewLengths=lengths;
    if(!lens&&!board&&mobile&&!kind&&!tracks.length&&!variants.has(indices)){
      const full=indices.data,overview=overviewIndices(lengths,full.constructor);
      if(overview.length<full.length)variants.set(indices,{full,overview});
    }
    const material=new Material3D({
      roughness:[.37,.49,.42][kind],metallic:0,baseColor:0xffffff,vertexColors:true,
      extraBits:bits
    });
    material.state.culling=false;
    if(sway)motions.push(displacement(material,sway));
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:!board,receiveShadow:true}));
    if(lens&&!board&&!kind&&!tracks.length&&strip.curveLevels){
      const levels={full:geometry};
      curves.set(mesh,levels);
      for(const name of ['portrait','wide']){
        const data=strip.curveLevels[name];
        if(data)levels[name]=new Geometry3D({attributes:geometry.attributes,indices:data,
          bounds3D,dynamic:true,extraBits:geometry.extraBits});
      }
    }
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
  const add=bytes=>append(decodeMaxPart(bytes,true,new Set(layouts.keys())));
  async function warm(mesh,upload){
    const levels=curves.get(mesh);
    if(!levels)return;
    for(const geometry of [levels.portrait,levels.wide])if(geometry)await upload({geometry});
  }
  function destroy(){
    for(const [mesh,{full,portrait,wide}] of curves){
      mesh.geometry=full;
      for(const geometry of [portrait,wide]){
        if(!geometry)continue;
        const buffer=geometry.indexBuffer;
        geometry.destroy(false);
        buffer.destroy();
      }
    }
    curves.clear();
  }
  return {append,add,pose,detail,warm,destroy};
}
