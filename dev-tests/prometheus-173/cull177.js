import {Box,Frustum,Geometry3D,Material3D,Matrix4,Mesh3D,RenderPassBit} from '@pixi/3d';

// Only the lab's immutable GAIA batches. Their dynamic flag in Pixi means
// dedicated buffers. The optional vertex bits below only copy a varying.
// This also accepts the worker copies of those bits without relying on
// object identity. Never infer the occupied volume from an actor's bind pose.
const rigid=/^(?:GAIA MAX · (?:soil|paving|ivy|masonry|charred beams|wrought iron|broken wheel)|gaia\/bedrock)$/;
const varying=/^output\.(?:vSurface141|vGaiaStone|vAleaBind)=input\.aPosition\.xyz;$/;
function fixed(mesh){
  const g=mesh.geometry,m=mesh.material;
  if(mesh.constructor!==Mesh3D||!rigid.test(mesh.label)||mesh.skeleton||mesh.weights||
    g.constructor!==Geometry3D||g.topology!=='triangle-list'||!g.indices?.length||
    g.morphTargetCount||g.attributes?.aJoints||g.attributes?.aWeights||mesh.billboardMode!=='none'||
    g.extraBits?.length||m?.constructor!==Material3D||m.topology||m._descriptorOptions||
    !m._passes||m._passes[RenderPassBit.OPAQUE]||m._passes[RenderPassBit.SHADOW]||
    !Array.isArray(m.extraBits))return false;
  for(const bit of m.extraBits){
    const v=bit?.gpu?.vertex;
    if(!v||bit.requires||!varying.test(v.end)||Object.keys(v).length!==1)return false;
  }
  return true;
}

// A world-space guard for the fixed, metre-scale lab scene. Keep boundary
// contact and absorb float32 transform and clip-plane roundoff.
const epsilon=.001;
function sunSweep(view,sample,matrix){
  if(!view.lights)return;
  let sun;
  for(const light of view.lights){
    if(!light.castShadow)continue;
    if(sun||light.type!=='directional')return;
    sun=light;
  }
  const settings=sun?.shadow,bounds=settings?.bounds;
  if(!(bounds instanceof Box)||bounds.isEmpty()||settings.cascades!==undefined||
    settings.update!==1||!(settings.bias>=0)||!(settings.normalBias>=0)||
    view.shadowFilter!=='pcf-high'||view.shadowQuality!=='ultra'||
    !(sample.sunSize>=1024&&sample.sunSize<=4096))return;
  const {min,max}=bounds;
  const extent=Math.hypot(max.x-min.x,max.y-min.y,max.z-min.z);
  // Pixi 3D 0.2 pads the projection of the fixed box by 10%. Its diagonal
  // bounds either projection. Cover ±2 PCF taps, bilinear filtering, texel
  // rounding and receiver normal bias. The 177 probe guarantees a 4096
  // atlas. The pre-probe size can only enlarge this conservative margin.
  const pad=epsilon+4*Math.SQRT2*1.1*extent/sample.sunSize+2*settings.normalBias;
  if(!Number.isFinite(pad)||!(extent>0)||!sun.getGlobalTransform)return;
  const m=sun.getGlobalTransform(matrix).elements;
  // The diagonal bound assumes orthonormal light axes. Ray direction is
  // local -Z. Positive shadow.bias can only move a receiver toward the sun.
  for(let i=0;i<12;i+=4)for(let j=i;j<12;j+=4){
    const dot=m[i]*m[j]+m[i+1]*m[j+1]+m[i+2]*m[j+2];
    if(!(Math.abs(dot-(i===j?1:0))<1e-5))return;
  }
  return {x:-m[8],y:-m[9],z:-m[10],pad};
}

// Each inward plane admits a range of ray times for the most favourable
// corner. Only reject a caster when even those ranges have no common time
// t >= 0. A receiver may be anywhere inside the frustum, at any height.
function omitted({min,max},planes,ray){
  let enter=0,exit=Infinity,skip=0;
  for(let i=0;i<24;i+=4){
    const x=planes[i],y=planes[i+1],z=planes[i+2];
    const d=x*(x<0?min.x:max.x)+y*(y<0?min.y:max.y)+z*(z<0?min.z:max.z)+planes[i+3];
    if(d < -epsilon)skip=RenderPassBit.OPAQUE;
    if(!ray)continue;
    const speed=x*ray.x+y*ray.y+z*ray.z;
    if(speed>0)enter=Math.max(enter,(-d-ray.pad)/speed);
    else if(speed<0)exit=Math.min(exit,(-d-ray.pad)/speed);
    else if(d < -ray.pad)exit=-Infinity;
    if(enter>exit)return skip|RenderPassBit.SHADOW;
  }
  return skip;
}

export function cull177({shadow=true,frustum=true}={}){
  const flags=(shadow?RenderPassBit.SHADOW:0)|(frustum?RenderPassBit.OPAQUE:0);
  const world=new Matrix4(),matrix=new Matrix4(),projection=new Matrix4(),volume=new Frustum(),box=new Box();
  const opaque=[],casters=[];
  let frames=0,measuredFrames=0,measuredAppliedFrames=0,opaqueDraws=0,shadowDraws=0,
    opaqueTriangles=0,shadowTriangles=0,closed=false;
  function reset(){
    frames=measuredFrames=measuredAppliedFrames=opaqueDraws=shadowDraws=opaqueTriangles=shadowTriangles=0;
  }
  function afterRender(){
    for(const node of opaque)if(!node.destroyed)node.enablePass('opaque');
    for(const node of casters)if(!node.destroyed)node.enablePass('shadow');
    opaque.length=casters.length=0;
  }
  function beforeRender(view,group,ready,rect,sample={}){
    const camera=view?.camera;
    if(closed||!group||!rect?.principals||camera?.mode!=='perspective'||camera.clippingPlane||camera.renderTexture||
      camera.jitter?.x||camera.jitter?.y||camera.viewport?.width!==1||camera.viewport.height!==1||
      camera.viewport.x||camera.viewport.y||!camera.getGlobalTransform||!camera.computeProjection)return;
    const [w,h]=sample.raster??[rect.w,rect.h];
    if(!(w>0&&h>0&&camera.near>0&&camera.far>camera.near&&camera.zoom>0&&camera.fov>0&&camera.fov<180))return;
    // The view's cached matrices still describe the preceding frame here.
    camera.getGlobalTransform(world);
    if(!(Math.abs(world.determinant())>1e-6))return;
    matrix.getInverse(world);
    camera.computeProjection(w/h,projection).multiply(matrix);
    const planes=volume.setFromProjectionMatrix(projection).planesData;
    if(!planes.every(Number.isFinite))return;
    const ray=shadow&&sunSweep(view,sample,world);
    const measured=!!sample.onComplete;
    function visit(node){
      if(!node.visible)return;
      if(!node.geometry){for(const child of node.children)visit(child);return;}
      const passes=node.renderPassMask&flags;
      if(!passes||!fixed(node))return;
      node.geometry.bounds3D.applyMatrix4(node.getGlobalTransform(world),box);
      if(box.isEmpty())return;
      const skip=passes&omitted(box,planes,ray);
      if(skip&RenderPassBit.OPAQUE){
        opaque.push(node);node.disablePass('opaque');
        if(measured)opaqueTriangles+=node.geometry.indices.length/3;
      }
      if(skip&RenderPassBit.SHADOW){
        casters.push(node);node.disablePass('shadow');
        if(measured)shadowTriangles+=node.geometry.indices.length/3;
      }
    }
    visit(group);
    frames++;
    if(measured){
      measuredFrames++;
      if(opaque.length||casters.length)measuredAppliedFrames++;
      opaqueDraws+=opaque.length;shadowDraws+=casters.length;
    }
  }
  return {beforeRender,afterRender,reset,destroy(){afterRender();closed=true;},
    stats:()=>({shadow,frustum,applied:measuredAppliedFrames>0,frames,measuredFrames,
      measuredAppliedFrames,opaqueDraws,shadowDraws,opaqueTriangles,shadowTriangles})};
}
