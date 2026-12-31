import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import modelUrl from './skelettbyn-max.glb?url';
import vertexShader from './lit.vert?raw';
import fragmentShader from './lit.frag?raw';
import {createPedestal} from './podium.js';
import {engrave} from './inscription.js';
import {shapeRelief} from './relief.js';
import {prepareRelief} from './cull.js';

function disposeObject(scene) {
  const resources=new Set();
  scene.traverse(o=>{
    if(!o.isMesh)return;
    resources.add(o.geometry);
    resources.add(o.material);
    for(const v of Object.values(o.material)) if(v?.isTexture) resources.add(v);
    for(const u of Object.values(o.material.uniforms||{})) if(u.value?.isTexture) resources.add(u.value);
  });
  for(const entry of resources) {
    entry.dispose();
    if(entry.isTexture)entry.image?.close?.();
  }
}

function medalMaterial(old, shared, ribbon) {
  const defines={};
  if(old.map) defines.MAP=1;
  if(old.metalnessMap) defines.SURFACE=1;
  if(old.normalMap) {
    defines.NORMAL=1;
    defines.NSCALE=old.normalScale.x.toFixed(3);
  }
  if(ribbon) {
    if(old.normalMap && old.metalnessMap)defines.RIBBON=1;
    else if(old.name.startsWith('Band'))defines.SELVEDGE=1;
  } else {
    if(old.name.startsWith('Gravkapellet'))defines.FIRES=1;
    if(old.name.startsWith('Krönika'))defines.REVERSE=1;
  }
  if(old.name.startsWith('Bärnsten'))defines.CRYSTAL=1;
  if(old.name.startsWith('Bergkristall'))defines.QUARTZ=1;
  // The material shader decodes the original pigment before lighting.
  for(const t of [old.map,old.normalMap,old.metalnessMap,old.emissiveMap]){
    if(t){t.encoding=THREE.LinearEncoding;t.anisotropy=4;}
  }
  return new THREE.ShaderMaterial({
    name:old.name,vertexShader,fragmentShader,defines,
    uniforms:{...shared,
      colortex:{value:old.map}, normaltex:{value:old.normalMap},
      ormtex:{value:old.metalnessMap},lighttex:{value:old.emissiveMap},
      pigment:{value:old.color.clone().convertLinearToSRGB()},
      finish:{value:new THREE.Vector2(old.metalness,old.roughness)}
    }
  });
}

export async function makeStage(signal) {
  const data=await fetch(modelUrl,{signal});
  if(!data.ok)throw Error('Medaljens modell saknas');
  const bytes=await data.arrayBuffer();
  signal.throwIfAborted();
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf=await loader.parseAsync(bytes,'');
  const scene=new THREE.Scene(),medal=gltf.scene;
  scene.add(medal);
  if(signal.aborted){disposeObject(scene);signal.throwIfAborted();}
  const canvas=document.createElement('canvas');
  canvas.width=800;canvas.height=136;
  const inscription=new THREE.CanvasTexture(canvas);
  inscription.flipY=false;
  inscription.anisotropy=4;
  const shared={inscription:{value:inscription},time:{value:0},glow:{value:0},sweep:{value:0},mood:{value:0}};
  const replacements=new Map();
  const reliefs=[];
  try{
    medal.traverse(o=>{
      if(!o.isMesh)return;
      // The band and chapel share texture atlases but need different finishes.
      const ribbon=o.name.startsWith('Ordensband');
      shapeRelief(o);
      const old=o.material;
      if(!replacements.has(old))replacements.set(old,new Map());
      const finishes=replacements.get(old);
      if(!finishes.has(ribbon))finishes.set(ribbon,medalMaterial(old,shared,ribbon));
      o.material=finishes.get(ribbon);
      const d=o.material.defines;
      if(d.FIRES || d.REVERSE || d.RIBBON)reliefs.push(prepareRelief(o));
    });
    for(const old of replacements.keys())old.dispose();
    if(!reliefs.length || !medal.children.some(o=>o.material?.defines?.REVERSE))throw Error('Gravyr saknas');
    medal.scale.setScalar(7.4);
    const pedestal=createPedestal(THREE);
    scene.add(pedestal);
    const views=new Set();
    function createView(canvas) {
      const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
      if(!gl)throw Error('WebGL 2 behövs för medaljen.');
      const renderer=new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
      const camera=new THREE.PerspectiveCamera(24,1,.05,12);
      const view={
        gl,
        resize(){
          const w=canvas.clientWidth,h=canvas.clientHeight;
          if(!w||!h)return false;
          const dpr=Math.min(window.devicePixelRatio||1,2.5,Math.sqrt(2350000/(w*h)));
          const width=Math.round(w*dpr),height=Math.round(h*dpr);
          if(canvas.width===width&&canvas.height===height)return false;
          renderer.setSize(width,height,false);
          camera.aspect=width/height;
          camera.updateProjectionMatrix();
          return true;
        },
        draw(t,angle,tilt,detail,animated){
          const float=animated ? .024*Math.sin(t*1.72):0;
          medal.position.y=.681+float;
          medal.rotation.set(tilt,angle,0,'XYZ');
          shared.time.value=t;
          shared.sweep.value=.7*Math.sin(t*.57);
          shared.glow.value=.64*Math.sin(t*5.7)+.29*Math.sin(t*11.37)+.19*Math.sin(t*19);
          const ribbon=detail==='ribbon';
          const target=ribbon ? medal.position.y+.419*Math.cos(tilt) : detail ? .564:.465;
          const span=ribbon ? Math.max(.41,.70/camera.aspect)
            : detail ? Math.max(.79,.731/camera.aspect) : Math.max(1.80,.99/camera.aspect);
          const distance=span/(2*Math.tan(Math.PI/15));
          camera.position.set(0,target+distance*(detail ? .033:.195),distance);
          camera.lookAt(0,target,0);
          pedestal.visible=!detail;
          medal.updateMatrixWorld(true);
          for(const update of reliefs)update(camera);
          renderer.render(scene,camera);
          return renderer.info.render.triangles;
        },
        destroy(){
          if(!views.delete(view))return;
          renderer.dispose();
          renderer.forceContextLoss();
        }
      };
      views.add(view);
      view.resize();
      return view;
    }
    let previous=null;
    return {
      createView,
      updateName(name,force=false){
        if(name===previous&&!force)return;
        engrave(canvas,name);
        inscription.needsUpdate=true;
        previous=name;
      },
      destroy(){disposeObject(scene);for(const v of views)v.destroy();}
    };
  }catch(error){disposeObject(scene);inscription.dispose();throw error;}
}
