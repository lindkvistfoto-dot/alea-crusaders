import {FlatMaterial} from '@pixi/3d';
import {groundPose} from '../../features/map/prometheus/gaia-footing.js';

const targets={actorsOff:'all',lyraOff:'lyra',astridOff:'astrid',evalinOff:'evalin',guardOff:'guard',fireOff:'fire'};

// G. The two views may use the very same immutable GAIA height field.
// The heading, footedness and fall track all affect the resulting plane.
// Snapshot their inputs before posing. A pooled actor is not a cache key.
function sharedGround(){
  const report={variant:'sharedGround',applied:false,mapContacts:0,lensContacts:0,sharedContacts:0,fallbackContacts:0};
  const cache=new Map();
  let serial=0,closed=false;
  function beginPair(){
    const pair=++serial;
    cache.clear();
    function map(surface,p,r){
      const ground=groundPose(surface,p,r);
      if(closed||pair!==serial||p.id==null)return ground;
      if(!ground){cache.delete(p.id);return;}
      report.mapContacts++;
      const {model,x,y,dx,dy,angle,kit,target,kind,t,lift}=p;
      cache.set(p.id,{surface,r,model,x,y,dx,dy,angle,kit,target,kind,t,lift,
        level:p.visual?.dataset?.icarus,mirror:p.data?.mirror,ground});
      return ground;
    }
    function lens(surface,p,r){
      if(closed||pair!==serial)return groundPose(surface,p,r);
      const a=cache.get(p.id);
      if(a&&a.surface===surface&&a.r===r&&a.model===p.model&&a.x===p.x&&a.y===p.y&&
        a.dx===p.dx&&a.dy===p.dy&&a.angle===p.angle&&a.kit===p.kit&&a.target===p.target&&
        a.kind===p.kind&&a.t===p.t&&a.lift===p.lift&&a.level===p.visual?.dataset?.icarus&&
        a.mirror===p.data?.mirror){
        report.sharedContacts++;report.lensContacts++;report.applied=true;
        // Only the pure foot/height functions and scalar results can cross
        // over. Each rig still controls its own IK, transforms and palette.
        return {...a.ground};
      }
      const ground=groundPose(surface,p,r);
      if(ground){report.fallbackContacts++;report.lensContacts++;}
      return ground;
    }
    return {map,lens};
  }
  return {beginPair,stats:()=>({...report}),destroy(){closed=true;cache.clear();}};
}

// D. Lyra's pose and compressed hair live in custom vertex code. Preserve
// the bit order, shape pass, headers, texture slots and all vertex inputs.
// Give the unlit versions distinct names in Pixi's shared shader cache.
function plainMaterial(source){
  const textures={},fields=new Set();
  const extraBits=source.extraBits.map(bit=>{
    for(const slot of bit.textures||[]){
      const key=typeof slot==='string'?slot:slot.name;
      textures[key]=source.textures[key];
    }
    for(const name in bit.bindings?.material)fields.add(name);
    const plain={...bit,name:bit.name+'_plain174'};
    for(const backend of ['gl','gpu'])if(bit[backend]){
      plain[backend]={...bit[backend]};
      delete plain[backend].fragment;
    }
    return plain;
  });
  const {alphaMode,alphaCutoff,baseColor,doubleSided,vertexColors,topology}=source;
  const flat=new FlatMaterial({extraBits,textures,baseColorTexture:source.textures.baseColor,
    alphaMode,alphaCutoff,baseColor,doubleSided,vertexColors,topology});
  flat.colorSpace=source.colorSpace;
  flat.state.culling=source.state.culling;
  flat.state.blendMode=source.state.blendMode;
  // Pixi's blendMode setter enables blending even on an opaque surface.
  flat.state.blend=source.state.blend;
  flat.state.depthMask=source.state.depthMask;
  return {flat,fields};
}

export function models174(variant){
  if(variant==='sharedGround')return sharedGround();
  const plain=variant==='plainMaterials',target=targets[variant];
  const actors=new WeakMap(),materials=new Map(),changed=[];
  let closed=false;
  let report={variant,applied:false};
  function inspectActor(actor,p){
    if(!closed&&(plain||target==='all'||target===p.model))actors.set(p,actor);
  }
  function afterRender(){
    for(const {node,original} of changed){
      if(node.destroyed)continue;
      if(plain)node.material=original;
      else node.visible=true;
    }
    changed.length=0;
  }
  function visit(node,proxy){
    if(!node.visible)return 0;
    let triangles=0;
    if(node.geometry&&node.material){
      if(node!==proxy)triangles=node.geometry.originalTriangles??(node.geometry.indices?.length??0)/3;
      if(plain){
        const original=node.material;
        let entry=materials.get(original);
        if(!entry)materials.set(original,entry=plainMaterial(original));
        const {flat,fields}=entry;
        for(const name of fields)flat.data[name]=original.data[name];
        flat.alpha=original.alpha;
        changed.push({node,original});
        node.material=flat;
      }else{
        // Hide only the geometry. Keep the rig, point lights, selection,
        // spell anchors and animation clocks in the original update path.
        changed.push({node});
        node.visible=false;
      }
    }
    if(node!==proxy)for(const child of node.children||[])triangles+=visit(child,proxy);
    return triangles;
  }
  function beforeRender(view,terrainGroup,ready,rect,sample){
    if(closed||!plain&&!target)return;
    afterRender();
    const byModel={};
    let affected=0;
    try{
      for(const p of ready){
        const actor=actors.get(p);
        if(!actor)continue;
        const triangles=visit(actor.node,actor.shadowProxy);
        if(!triangles)continue;
        byModel[p.model]=(byModel[p.model]||0)+triangles;
        affected+=triangles;
        if(!plain&&sample){
          if(sample.drawn>0)sample.drawn--;
          if(p.background&&sample.extras>0){sample.extras--;sample.backgroundTriangles-=triangles;}
          const group=p.background?sample.models?.background:sample.models?.main;
          if(group)group[p.model]-=triangles;
        }
      }
      const hiddenTriangles=plain?0:affected;
      report={variant,applied:affected>0,byModel,meshes:changed.length,originalTriangles:sample?.triangles,
        hiddenTriangles,plainTriangles:plain?affected:0};
      if(hiddenTriangles&&sample?.triangles!=null)sample.triangles-=hiddenTriangles;
    }catch(error){afterRender();throw error;}
  }
  function destroy(){
    closed=true;afterRender();
    for(const {flat} of materials.values())flat.destroy();
    materials.clear();
  }
  return {inspectActor,beforeRender,afterRender,stats:()=>report,destroy};
}
