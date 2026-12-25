import {Application} from 'pixi.js';
import {
  View3D,Container3D,Mesh3D,Geometry3D,DirectionalLight,Quaternion,Vector3,
  glbToGltf,getBuffer,getBufferAsFloat32
} from '@pixi/3d';
import {jewelMaterial} from './material.js';

// Only this packed, untextured, identity-transform die is loaded here.
// The three primitive groups interlock in one local coordinate system.
export function readStone(data){
  const {json,buffers}=glbToGltf(data);
  return json.meshes.flatMap(mesh=>mesh.primitives.map(({attributes,indices,material})=>({
    name:json.materials[material].name,
    geometry:{
      positions:getBufferAsFloat32(json,buffers,attributes.POSITION),
      normals:getBufferAsFloat32(json,buffers,attributes.NORMAL),
      indices:getBuffer(json,buffers,indices)
    }
  })));
}

const front=new Vector3(0,0,1);
export function facePose({normal,up}){
  const q=new Quaternion().setFromUnitVectors(new Vector3(...normal).normalize(),front);
  const tilt=new Vector3(...up).applyQuaternion(q);
  const align=new Quaternion().setFromAxisAngle(front,Math.atan2(tilt.x,tilt.y)-.125);
  return q.premultiply(align).premultiply(new Quaternion().setFromEuler({x:-.229,y:.045,z:0})).normalize();
}

export async function emerald(host,url,faces,onValue,stone='emerald'){
  const sides=faces.length;
  const app=new Application();
  const events=new AbortController();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const poses=new Map(faces.map(face=>[face.value,facePose(face)]));
  const parts=[];
  let observer,frame,drag,closed=false;
  function dispose(){
    if(closed)return;
    closed=true;
    events.abort();
    observer?.disconnect();
    cancelAnimationFrame(frame);
    for(const {part} of parts){
      const geometry=part.geometry;
      part.destroy({material:true});
      geometry.destroy(true);
    }
    if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});
  }
  try{
    await app.init({preference:['webgl'],width:16,height:16,resolution:1,
      backgroundAlpha:0,antialias:true,autoStart:false});
    const {renderer,canvas}=app;
    if(!renderer.gl?.getParameter(renderer.gl.VERSION)?.includes('WebGL 2')){
      throw new Error('WebGL 2 krävs för T'+sides);
    }
    const response=await fetch(url);
    if(!response.ok)throw new Error('T'+sides+' · HTTP '+response.status);
    const model=readStone(await response.arrayBuffer());

    const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
      environment:{skyColor:0xe9f9ff,groundColor:0x9b7758,intensity:.49}});
    app.stage.addChild(view);
    const die=new Container3D(),origin=new Vector3();
    view.root.addChild(die);
    for(const {name,geometry} of model){
      const part=new Mesh3D({geometry:new Geometry3D(geometry),material:jewelMaterial(name,faces[0].goldDepth,stone),
        castShadow:false,receiveShadow:false});
      die.addChild(part);
      parts.push({name,part});
    }
    // Keep the longer tips of the T10 in frame during free rotation.
    view.camera.position.set(0,0,sides===10?5.85:5.55);
    view.camera.lookAt(origin);
    view.camera.usePerspective(23,.2,16);
    for(const [color,intensity,x,y,z] of [
      [0xffedd5,3.35,-4,6,6],[0xbbf6ff,1.58,5,1,2],[0xffecbc,3.85,-3,5,-4]
    ]){
      const light=new DirectionalLight({color,intensity});
      view.root.addChild(light);
      light.position.set(x,y,z);
      light.lookAt(origin);
    }
    const current=poses.get(sides).clone(),step=new Quaternion();
    function draw(){
      if(closed)return;
      die.quaternion=current;
      app.render();
    }
    // Keep the pose, the inlay and any roll already in progress.
    function setStone(next){
      if(closed||next===stone)return;
      for(const {name,part} of parts){
        if(name.startsWith('Gold'))continue;
        const previous=part.material;
        part.material=jewelMaterial(name,faces[0].goldDepth,next);
        previous.destroy();
      }
      stone=next;
      draw();
    }
    function resize(){
      const side=Math.max(1,Math.min(2048,Math.round(host.clientWidth*Math.max(1.5,devicePixelRatio))));
      if(side!==canvas.width)renderer.resize(side,side);
      draw();
    }
    host.append(canvas);
    resize();
    observer=new ResizeObserver(resize);
    observer.observe(host);

    // Every spin starts where the previous interaction stopped. Multiply a
    // pair of full rotations over the shortest arc to the requested face.
    function roll(n){
      if(closed)return;
      const end=poses.get(n);
      if(!end)throw new RangeError('Ogiltig sida för T'+sides);
      drag=null;
      cancelAnimationFrame(frame);
      const start=current.clone(),begin=performance.now();
      const axis=new Vector3(-.84,.5,.21).normalize();
      function tick(now){
        if(closed)return;
        const t=reduced.matches||document.hidden?1:Math.min(1,Math.max(0,now-begin)/1250);
        const ease=1-(1-t)**3;
        start.slerp(end,ease,current);
        current.premultiply(step.setFromAxisAngle(axis,4*Math.PI*ease)).normalize();
        draw();
        if(t<1)frame=requestAnimationFrame(tick);
        else onValue?.(n);
      }
      tick(begin);
    }
    function finish(event){
      if(drag?.id!==event.pointerId)return;
      drag=null;
      let nearest=-Infinity,shown;
      for(const face of faces){
        const z=new Vector3(...face.normal).applyQuaternion(current).z;
        if(z>nearest){nearest=z;shown=face.value}
      }
      onValue?.(shown);
    }
    const options={signal:events.signal};
    canvas.addEventListener('pointerdown',event=>{
      if(!event.isPrimary||event.button!==0)return;
      cancelAnimationFrame(frame);
      canvas.setPointerCapture(event.pointerId);
      drag={id:event.pointerId,x:event.clientX,y:event.clientY};
    },options);
    canvas.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId)return;
      const rate=Math.PI*1.35/Math.max(1,host.clientWidth);
      const x=(event.clientY-drag.y)*rate,y=(event.clientX-drag.x)*rate;
      drag.x=event.clientX;drag.y=event.clientY;
      current.premultiply(step.setFromEuler({x,y,z:0})).normalize();
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(draw);
    },options);
    canvas.addEventListener('lostpointercapture',finish,options);
    return {roll,setStone,dispose};
  }catch(error){dispose();throw error}
}
