import {Application} from 'pixi.js';
import {View3D,Container3D,Mesh3D,Geometry3D,DirectionalLight,Quaternion,Vector3} from '@pixi/3d';
import {readStone} from '../../src/features/dice/initiative/stone.js';
import {jewelMaterial} from '../../src/features/dice/initiative/material.js';
import {observePixels} from '../../src/features/dice/initiative/quality.js';
import {faceValues,shownValue} from '../../src/features/dice/max/catalog.js';
import {models} from './models.js';

const front=new Vector3(0,0,1);
const rad=Math.PI/180, restingAngle=29;
const tableTilt=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),restingAngle*rad);
const vertical=new Vector3(0,1,0);
export const tableUp=vertical.clone().applyQuaternion(tableTilt);
// Keep the engraved result prominent with enough turn to read the cut.
const angles={
  3:[-.30,-.54,-.22],6:[-.48,.46,-.08],
  8:[-.27,.17,.17],10:[-.23,.045,-.125],12:[-.29,.16,-.18],
  20:[-.19,.06,-.12],100:[-.23,.04,-.1]
};
export function orientation(sides,face){
  if(sides===4){
    // This face rests on the table. The other three share the winning tip.
    const q=new Quaternion().setFromUnitVectors(new Vector3(...face.normal).normalize(),new Vector3(0,-1,0));
    const rear=new Vector3(...face.up).applyQuaternion(q);
    const yaw=Math.PI-Math.atan2(rear.x,rear.z)-50*rad;
    return q.premultiply(new Quaternion().setFromAxisAngle(vertical,yaw)).premultiply(tableTilt).normalize();
  }
  const q=new Quaternion().setFromUnitVectors(new Vector3(...face.normal).normalize(),front);
  const tilt=new Vector3(...face.up).applyQuaternion(q);
  const [x,y,z]=angles[sides];
  q.premultiply(new Quaternion().setFromAxisAngle(front,Math.atan2(tilt.x,tilt.y)+z));
  return q.premultiply(new Quaternion().setFromEuler({x,y,z:0})).normalize();
}

export function resultFromPose(sides,faces,q){
  let best=-Infinity,shown;
  for(const face of faces){
    const normal=new Vector3(...face.normal).applyQuaternion(q);
    const score=sides===4?-normal.dot(tableUp):normal.z;
    if(score>best){best=score;shown=face.value}
  }
  return shown;
}

export async function makeView(host,onResult,onError){
  const app=new Application();
  const events=new AbortController(),signal=events.signal;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const dice=[];
  let sides,stone,frame,drag,unwatch,pending,pixels,elevation,animating=false,disposed=false;
  function cancel(){
    cancelAnimationFrame(frame);
    drag=null;
    animating=false;
  }
  function clear(){
    cancel();
    for(const {node,parts} of dice){
      for(const {mesh} of parts){
        const geometry=mesh.geometry;
        mesh.destroy({material:true});
        geometry.destroy(true);
      }
      node.destroy();
    }
    dice.length=0;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    pending?.abort();
    unwatch?.();
    events.abort();
    clear();
    if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});
  }
  try{
    await app.init({preference:['webgl'],width:16,height:16,resolution:1,
      backgroundAlpha:0,antialias:true,autoStart:false,powerPreference:'low-power'});
    const {canvas,renderer}=app;
    const gl=renderer.gl;
    if(!gl?.getParameter(gl.VERSION)?.includes('WebGL 2'))throw Error('WebGL 2 krävs');
    const limit=Math.min(2560,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      gl.getParameter(gl.MAX_TEXTURE_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
      environment:{skyColor:0xe9f9ff,groundColor:0x9b7758,intensity:.49}});
    app.stage.addChild(view);
    const origin=new Vector3();

    view.camera.usePerspective(23,.2,18);
    function setElevation(degrees){
      elevation=Math.max(8,Math.min(85,degrees));
      const pitch=(elevation-restingAngle)*rad;
      const distance=sides===100?11.2:sides===10?5.93:sides===4?5.19:5.58;
      view.camera.position.set(0,distance*Math.sin(pitch),distance*Math.cos(pitch));
      view.camera.lookAt(origin);
    }
    for(const [color,intensity,x,y,z] of [
      [0xffedd5,3.35,-4,6,6],[0xbbf6ff,1.58,5,1,2],[0xffecbc,3.85,-3,5,-4]
    ]){
      const light=new DirectionalLight({color,intensity});
      view.root.addChild(light);
      light.position.set(x,y,z);
      light.lookAt(origin);
    }
    function draw(){
      if(disposed||!dice.length)return;
      try{
        // Match the initiative dice. Supersample the settled engraving,
        // use the motion budget while rolling and leave the GPU idle at rest.
        const size=Math.min(limit,animating||drag?pixels.motion:pixels.face);
        if(canvas.width!==size)renderer.resize(size,size);
        app.render();
      }catch(error){onError(error)}
    }
    function paintStone(next){
      if(next===stone)return;
      for(const {parts,faces} of dice)for(const {name,mesh} of parts){
        if(name.startsWith('Gold'))continue;
        const old=mesh.material;
        mesh.material=jewelMaterial(name,faces[0].goldDepth,next);
        old.destroy();
      }
      stone=next;
      draw();
    }
    async function select(size,gem,result){
      const values=faceValues(size,result);
      pending?.abort();
      cancel();
      const request=pending=new AbortController();
      let loaded;
      try{
        loaded=await Promise.all(models[size].map(async([url,faces])=>{
          const response=await fetch(url,{signal:request.signal});
          if(!response.ok)throw Error('T'+size+' · HTTP '+response.status);
          return {model:readStone(await response.arrayBuffer()),faces};
        }));
      }catch(error){if(!request.signal.aborted)throw error;return false}
      if(disposed||request.signal.aborted)return false;
      clear();
      sides=size;
      stone=gem;
      setElevation(restingAngle);
      for(const [i,{model,faces}] of loaded.entries()){
        const node=new Container3D(),parts=[];
        view.root.addChild(node);
        dice.push({node,parts,faces});
        if(size===100)node.position.set(i?1.092:-1.092,i?-.19:.19,0);
        for(const {name,geometry} of model){
          const mesh=new Mesh3D({geometry:new Geometry3D(geometry),
            material:jewelMaterial(name,faces[0].goldDepth,gem),castShadow:false,receiveShadow:false});
          node.addChild(mesh);
          parts.push({name,mesh});
        }
        node.quaternion=orientation(size,faces.find(f=>f.value===values[i]));
      }
      draw();
      return true;
    }

    function show(result,spin=false){
      const values=faceValues(sides,result);
      cancel();
      const clips=dice.map(({node,faces},i)=>{
        const choices=faces.filter(f=>f.value===values[i]);
        const target=choices[spin?Math.floor(Math.random()*choices.length):0];
        return {node,start:node.quaternion.clone(),end:orientation(sides,target),
          axis:new Vector3(-.84,i?-.58:.5,.21).normalize(),q:new Quaternion(),step:new Quaternion()};
      });
      const begin=performance.now(),duration=spin?1120:355;
      function tick(now){
        if(disposed)return;
        const t=reduced.matches||document.hidden?1:Math.min(1,Math.max(0,(now-begin)/duration));
        const u=1-(1-t)**3;
        for(const {node,start,end,axis,q,step} of clips){
          start.slerp(end,u,q);
          if(spin)q.premultiply(step.setFromAxisAngle(axis,4*Math.PI*u)).normalize();
          node.quaternion=q;
        }
        animating=t<1;
        draw();
        if(disposed)return;
        if(t<1)frame=requestAnimationFrame(tick);
        else onResult(result);
      }
      tick(begin);
    }

    host.append(canvas);
    unwatch=observePixels(host,sizes=>{
      pixels=sizes;
      draw();
    });
    canvas.style.touchAction='pinch-zoom';
    canvas.addEventListener('webglcontextlost',()=>onError(Error('WebGL avbröts')),{signal});
    canvas.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||!dice.length||(sides===4&&animating))return;
      cancel();
      canvas.setPointerCapture(e.pointerId);
      const index=sides===100&&e.offsetX>=canvas.clientWidth/2?1:0;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,node:dice[index].node};
    },{signal});
    canvas.addEventListener('pointermove',e=>{
      if(e.pointerId!==drag?.id)return;
      const rate=Math.PI*(sides===100?2.45:1.32)/canvas.clientWidth;
      const x=(e.clientY-drag.y)*rate,y=(e.clientX-drag.x)*rate;
      drag.x=e.clientX;drag.y=e.clientY;
      // Inspect a settled T4 around its upright axis without changing the roll.
      // Vertical drags move only the camera, including the 80° map angle.
      if(sides===4)setElevation(elevation+x/(2*rad));
      const turn=sides===4?new Quaternion().setFromAxisAngle(tableUp,y):new Quaternion().setFromEuler({x,y,z:0});
      drag.node.quaternion=turn.multiply(drag.node.quaternion).normalize();
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(draw);
    },{signal});
    canvas.addEventListener('lostpointercapture',e=>{
      if(drag?.id!==e.pointerId)return;
      cancel();
      draw();
      if(disposed)return;
      const values=dice.map(({faces,node})=>resultFromPose(sides,faces,node.quaternion));
      onResult(shownValue(sides,values));
    },{signal});
    return {select,paintStone,show,dispose};
  }catch(error){dispose();throw error}
}
