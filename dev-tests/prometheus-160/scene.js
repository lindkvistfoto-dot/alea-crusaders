import {feathers,ribbons} from './models.js';
import {DirectionalLight,FlatMaterial,Geometry3D,Material3D} from '@pixi/3d';
import {boardProfile} from '../../features/map/prometheus/quality.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {idle} from '../bystrid-rotation/solo.js';
import {encounter,radius} from '../bystrid-rotation/trial.js';
import {config} from './plan.js';

export function setup(width,orbit){
  const {actors,room}=encounter(true);
  const profile={...boardProfile('max3d'),mobileBoard155:true,hdrGuard:true};
  const solo=actors.find(a=>a.id===['astrid','lyra','evalin','evalin'][orbit-3]);
  const span=7.5;
  const map={clientWidth:390,clientHeight:390,viewBox:{baseVal:{
    x:(solo??actors[0]).x/radius-span/2,y:(solo??actors[0]).y/radius-span/2,width:span,height:span}}};
  const scenery={objects:'3d',terrain:'3d'};
  function pose(t,empty=false){
    const items=actors.slice(0,orbit===1?6:3).map(({id,x,y},i)=>({
      ...idle(i<3?id:'guard',t),id,x:x/radius,y:y/radius,active:false,shown:true,angle:.25*i
    }));
    if(solo)items.splice(0,items.length,items.find(p=>p.id===solo.id));
    const rect=framing(map,items,profile,'map','lyra',null,orbit===1?t*Math.PI/3000:0,{dpr:width/390,scale:1,pitch:80});
    Object.assign(rect,{film:true,timeOfDay:'morning',cameraTheme:'village',trialTime:t,gaiaTime:t/1000});
    if(!empty&&(orbit<2||orbit===6))Object.assign(rect,{room,scenery});
    return {items:empty?[]:items,rect};
  }
  return {pose,profile};
}

// Only attached to the disposable test scene. Keep the rig, camera, light
// fit, contact poses and mesh bounds unchanged between isolation passes.
export function controls(){
  let sun,passes,flat;
  const rigs=new Map(),parts=[],alternates=[];
  function inspect({node},p){
    if(rigs.has(node))return;
    rigs.set(node,p.model);
    function walk(mesh){
      const g=mesh.geometry;
      if(g)parts.push({mesh,model:p.model,hair:!!(g.hairData||g.overviewLengths),material:mesh.material});
      for(const child of mesh.children||[])walk(child);
    }
    walk(node);
  }
  function prepare(){
    for(const part of parts){
      const {mesh,hair}=part,g=mesh.geometry;
      const plume=mesh.label==='body/featherBody'||mesh.label==='body/feather';
      if(!g.dynamic||(!hair&&!plume)||g.morphTargetCount)continue;
      const indices=hair?ribbons(g.indices.subarray(0,g.indexCount||g.indices.length)):feathers(g);
      if(indices)replace(part,g,indices,hair?'strands':'plumes');
    }
  }
  function replace(part,g,indices,kind){
    const next=new Geometry3D({attributes:g.attributes,indices,bounds3D:g.bounds3D,dynamic:true,extraBits:g.extraBits});
    if(g.hairData)next.hairData=g.hairData;
    alternates.push({mesh:part.mesh,original:g,next,kind});
  }
  function select(key){
    Object.assign(trial,config(key));
    for(const {mesh,next,original,kind} of alternates)mesh.geometry=key===kind||key==='combo'?next:original;
    for(const {mesh,hair,material} of parts){
      // Preserve the custom vertex stages of Lyra's 131 material and
      // Astrid's moving hair, even in the flat shading experiment.
      if(hair||!(material instanceof Material3D)||mesh.label?.startsWith('131/')||material.alphaMode==='blend'||mesh.geometry.extraBits?.length)continue;
      if(key==='flat'){
        flat??=new FlatMaterial({baseColor:0xccaa77});
        flat.state.culling=false;
      }
      if(key==='flat'||mesh.material===flat)mesh.material=key==='flat'?flat:material;
    }
  }
  function beforeRender(view,terrain,ready=[]){
    const {key}=trial;
    sun??=view.root.children.find(n=>n instanceof DirectionalLight&&n.castShadow);
    if(!sun)throw Error('Solen saknas');
    sun.castShadow=key!=='sun';
    if(terrain)terrain.visible=key!=='terrain';
    if(key==='terrain'&&!terrain)throw Error('Terrängen saknas');
    if(key==='post'){
      passes??=view.passes.map(p=>p.enabled);
      for(const p of view.passes)p.enabled=false;
    }else if(passes){
      view.passes.forEach((p,i)=>{p.enabled=passes[i];});passes=null;
    }
    if(['astrid','lyra','evalin'].includes(key)){
      for(const [node,model] of rigs)if(model===key)node.visible=false;
      for(const actor of ready)if(actor.model===key)actor.shown=false;
    }
  }
  // Only test occlusion on a paused pose. A mesh invisible in this shot
  // can emerge during the next step, so never remove it in live combat.
  function audit(){
    const candidates=[];
    for(const id of ['astrid','lyra','evalin']){
      const meshes=parts.filter(({model,hair,mesh})=>model===id&&!hair&&mesh.visible&&
        mesh.label!=='shadow/evalin'&&mesh.geometry.indices?.length);
      meshes.sort((a,b)=>b.mesh.geometry.indices.length-a.mesh.geometry.indices.length);
      for(const {mesh} of meshes.slice(0,3))candidates.push({id,mesh});
    }
    return candidates;
  }
  function destroy(){
    select('ref');
    for(const {next} of alternates){
      const buffer=next.indexBuffer;next.destroy(false);buffer.destroy();
    }
    flat?.destroy();
  }
  const trial={preload:true,beforeRender,select,inspect,prepare,destroy,audit};
  return trial;
}
