import {Geometry3D} from '@pixi/3d';
import {Buffer,BufferUsage} from 'pixi.js';

// Astrid MAX has independent buffers for position, joints, weights,
// normal, colour and hit zone. Group pose data and finish data by first
// use. Move complete 32-bit words. No conversion to a different format,
// triangle sorting, vertex welding or approximation of rig weights.
const formats={aPosition:['float32x3'],aJoints:['uint8x4'],aWeights:['unorm8x4','float32x4'],
  aNormal:['snorm16x4'],aColor:['float32x4'],aColor1:['unorm8x4']};
const strides={float32x3:12,uint8x4:4,unorm8x4:4,float32x4:16,snorm16x4:8};
function suitable(g){
  return g?.dynamic&&!g.morphTargetCount&&!g.extraBits?.length&&g.topology==='triangle-list'&&
    (g.indices instanceof Uint16Array||g.indices instanceof Uint32Array)&&g.indices.length>0&&
    g.indices.length%3===0&&(!g.indexCount||g.indexCount===g.indices.length);
}

export function pack178(g){
  if(!suitable(g))return;
  const src=g.attributes,n=src.aPosition?.buffer?.data?.length/3;
  if(!Number.isInteger(n)||n<=0||Object.keys(src).length!==6)return;
  for(const [key,allowed] of Object.entries(formats)){
    const a=src[key],data=a?.buffer?.data;
    if(!a||!allowed.includes(a.format)||a.stride!==strides[a.format]||a.offset||a.instance||
       !data||data.byteOffset%4||data.byteLength!==n*a.stride)return;
  }
  const input=g.indices,indices=new input.constructor(input.length);
  const oldToNew=new Int32Array(n).fill(-1),order=new Uint32Array(n);
  let count=0,moved=0;
  for(let i=0;i<input.length;i++){
    const v=input[i];
    if(v>=n)return;
    if(oldToNew[v]===-1){
      if(v!==count)moved++;
      oldToNew[v]=count;order[count++]=v;
    }
    indices[i]=oldToNew[v];
  }
  if(count!==n)return;
  const attributes={};
  for(const keys of [['aPosition','aJoints','aWeights'],['aNormal','aColor','aColor1']]){
    const stride=keys.reduce((sum,key)=>sum+src[key].stride,0);
    const words=new Uint32Array(n*stride/4);
    const buffer=new Buffer({data:words,usage:BufferUsage.VERTEX|BufferUsage.COPY_DST});
    let offset=0;
    for(const key of keys){
      const a=src[key],raw=a.buffer.data,w=a.stride/4;
      const data=new Uint32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
      for(let j=0,k=offset/4;j<n;j++,k+=stride/4){
        const index=order[j]*w;
        for(let l=0;l<w;l++)words[k+l]=data[index+l];
      }
      attributes[key]={buffer,offset,stride,format:a.format};
      offset+=a.stride;
    }
  }
  return {geometry:new Geometry3D({attributes,indices,bounds3D:g.bounds3D,dynamic:true}),moved,vertices:n};
}

// G is diagnostic only. Use the same chest/abdomen boundaries as the
// combat hit masks. Only remove triangles entirely inside the zone, in
// both passes. Pixel equality for sampled poses cannot prove occlusion.
export function torso178(g,hero){
  if(!suitable(g))return;
  const {aPosition:pos,aColor1:zone}=g.attributes;
  const p=pos?.buffer?.data,ids=zone?.buffer?.data;
  if(pos?.format!=='float32x3'||pos.stride!==12||pos.offset||!(p instanceof Float32Array))return;
  if(hero==='astrid'&&(zone?.format!=='unorm8x4'||zone.stride!==4||zone.offset||!(ids instanceof Uint8Array)))return;
  const inside=hero==='lyra'?i=>Math.abs(p[3*i])<1.72&&p[3*i+1]>-7.95&&p[3*i+1]<-1.85:
    i=>ids[i*4]===2||ids[i*4]===3;
  const src=g.indices,out=new src.constructor(src.length);
  let size=0;
  for(let j=0;j<src.length;j+=3){
    const a=src[j],b=src[j+1],c=src[j+2];
    if(inside(a)&&inside(b)&&inside(c))continue;
    out[size++]=a;out[size++]=b;out[size++]=c;
  }
  if(size===src.length)return;
  if(!size)return {geometry:null,removed:src.length/3};
  const indices=size%2&&src instanceof Uint16Array?new Uint32Array(out.subarray(0,size)):out.slice(0,size);
  return {geometry:new Geometry3D({attributes:g.attributes,indices,bounds3D:g.bounds3D,dynamic:true}),
    removed:(src.length-size)/3};
}

export function armor178(key){
  const packing=key==='armor',hero=key==='lyraTorso'?'lyra':'astrid';
  const copies=new WeakMap(),owned=[],actors=new WeakMap(),touched=[];
  let closed=false,frames,activeFrames,peakTriangles,peakRemoved,moved,vertices,batches,seen;
  function reset(){
    frames=activeFrames=peakTriangles=peakRemoved=moved=vertices=batches=0;
    seen=new WeakSet();
  }
  reset();
  function inspectActor(actor,p){
    if(!closed&&p.id===hero&&p.shown&&!p.background)actors.set(p,actor);
  }
  function beforeRender(view,terrain,ready){
    if(closed)return;
    frames++;
    let triangles=0,removed=0;
    for(const p of ready){
      const actor=actors.get(p);
      if(!actor)continue;
      for(const mesh of actor.node.children){
        if(!mesh.visible||!mesh.geometry)continue;
        const g=mesh.geometry,bits=mesh.material?.extraBits;
        const match=packing?bits?.some(b=>b.name==='alea05metal'||b.name==='alea05leather'):
          hero==='lyra'?mesh.label==='131/body':bits?.some(b=>b.name==='alea05skin');
        if(!match)continue;
        if(!copies.has(g)){
          const copy=packing?pack178(g):torso178(g,hero);
          copies.set(g,copy);
          if(copy?.geometry)owned.push(copy.geometry);
        }
        const copy=copies.get(g);
        if(!copy)continue;
        if(!seen.has(g)){
          seen.add(g);batches++;
          vertices+=copy.vertices||0;moved+=copy.moved||0;
        }
        touched.push({mesh,g});
        if(copy.geometry)mesh.geometry=copy.geometry;
        else mesh.visible=false;
        triangles+=g.indices.length/3;
        removed+=copy.removed||0;
      }
    }
    if(triangles)activeFrames++;
    peakTriangles=Math.max(peakTriangles,triangles);
    peakRemoved=Math.max(peakRemoved,removed);
  }
  function afterRender(){
    for(const {mesh,g} of touched)if(!mesh.destroyed){
      mesh.geometry=g;
      mesh.visible=true;
    }
    touched.length=0;
  }
  function destroy(){
    closed=true;afterRender();
    for(const g of owned){
      if(packing)g.destroy(true);
      else{
        const buffer=g.indexBuffer;
        g.destroy(false);
        buffer.destroy();
      }
    }
    owned.length=0;
  }
  return {inspectActor,beforeRender,afterRender,reset,destroy,
    stats:()=>({key,frames,activeFrames,batches,vertices,moved,peakTriangles,peakRemoved,
      applied:activeFrames>0&&(packing?vertices>0:peakRemoved>0)})};
}
