import * as T from 'three';
import { bays, bayPoint, buildHall } from './hall.js';
import { lightProbe } from './hall-materials.js';
import { halo } from './hall-light.js';
import { createMedal } from './room-medal.js';
import { createRoomHero } from './room-hero.js';

const clamp = T.MathUtils.clamp;
const V = T.Vector3;

export function mounts(items) {
  const layouts=[];
  for(const bay of bays) {
    const pieces=items.filter(item=>item.kind===bay.kind).slice(0,9);
    const n=pieces.length;
    const cols=n<2?1:n===2||n===4?2:3;
    const rows=Math.ceil(n/cols);
    const hero=bay.kind==='adventure';
    const dx=Math.min((hero?4.1:3.34)/cols,2.1);
    const dy=(hero?3.5:3.16)/rows;
    const r= n===1 ? (hero?1.12:.94) : Math.min(dx*.412,dy*.4);
    pieces.forEach((item,i)=>{
      const row=Math.floor(i/cols);
      const x=dx*(i%cols-(Math.min(n-row*cols,cols)-1)*.5);
      const y=bay.y+dy*((rows-1)*.5-row)-(n===1?.06:0);
      layouts.push({item,bay,r,x,y});
    });
  }
  return layouts;
}

function view(kind,aspect) {
  const bay=bays.find(b=>b.kind===kind);
  if(!bay) {
    const portrait=aspect<1.02;
    return {
      eye:new V(0,2.17,portrait?7.3:8.95), target:new V(0,2.93,-4.5),
      fov:portrait?56:clamp(72/aspect,42.5,58),
    };
  }
  const span=bay.kind==='adventure'?5.8:5.25;
  const distance=6.9;
  return {eye:bayPoint(bay,0,bay.y-.18,distance+.49),
    target:bayPoint(bay,0,bay.y,.49),
    fov:2*Math.atan(Math.max(5.47,span/aspect)/(2*distance))*180/Math.PI};
}

function backdrop() {
  const geometry=new T.PlaneGeometry(2,2);
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,.9999,1.);}`,
    fragmentShader:`varying vec2 v;
      void main(){
        float fade=smoothstep(.04,.77,distance(v,vec2(.4,.55)));
        float dust=fract(sin(dot(gl_FragCoord.xy,vec2(23.23,1.55)))*1357.)*.011;
        gl_FragColor=vec4(mix(vec3(.016,.012,.02),vec3(.002,.003,.008),fade)+dust*.32,.94);
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=500;
  return mesh;
}

function release(group) {
  const resources = new Set();
  group.traverse(o=>{
    if(o.geometry)resources.add(o.geometry);
    if(o.material){
      for(const m of [o.material].flat()) {
        resources.add(m);
        for(const v of Object.values(m))if(v?.isTexture)resources.add(v);
      }
    }
  });
  resources.forEach(r=>r.dispose());
  group.clear();
}

function mountPiece({item,bay,x,y,r},shade,onChange) {
  const anchor=new T.Group();
  anchor.position.copy(bayPoint(bay,x,y,.77));
  anchor.rotation.y=bay.angle;
  const shadow=new T.Mesh(new T.PlaneGeometry(2.94*r,2.94*r),
    new T.MeshBasicMaterial({map:shade,transparent:true,opacity:.93,color:0x010000,depthWrite:false}));
  shadow.position.set(.03,-r*.15,-.226);
  anchor.add(shadow);
  if(item.kind==='adventure') {
    for(const [color,width,z] of [[0xd59d4f,.8,-.157],[0x801029,.695,-.143],[0xb32c36,.51,-.128]]) {
      const strip=new T.Mesh(new T.BoxGeometry(width*r,.8*r,.012),new T.MeshStandardMaterial({color,roughness:.45}));
      strip.position.set(0,1.03*r,z);
      anchor.add(strip);
    }
    const clasp=new T.Mesh(new T.TorusGeometry(.117*r,.03*r,8,30),new T.MeshStandardMaterial({color:0xf8c673,metalness:.73,roughness:.27}));
    clasp.position.set(0,1.065*r,-.06);
    anchor.add(clasp);
  }
  const piece=createMedal(item,{detailed:false,onChange});
  anchor.add(piece.group);
  piece.group.scale.setScalar(r);
  return {anchor,piece,r,item};
}

export function createHall(canvas, {onLost, onFrame, read, compact}) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputEncoding=T.sRGBEncoding;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.1;
  renderer.autoClear=false;
  const scene=new T.Scene(),lens=new T.Scene();
  scene.background=new T.Color(0x080916);
  scene.fog=new T.FogExp2(new T.Color(.008,.015,.039),.021);
  const environment=lightProbe(renderer);
  scene.environment=lens.environment=environment.texture;
  const hall=buildHall(scene);
  const camera=new T.PerspectiveCamera(44,1,.065,55);
  const closeUp=new T.PerspectiveCamera(36,1,.01,40);
  closeUp.position.z=4.5;
  const key=new T.DirectionalLight(0xffe6c6,1.4);
  key.position.set(-2,3,4);
  const fill=new T.DirectionalLight(0xa6cfff,1.08);
  fill.position.set(5,1,2);
  lens.add(key,fill,new T.HemisphereLight(0xdee5ff,0xd99074,.63));
  const mask=backdrop();
  scene.add(mask);
  mask.visible=false;
  const shade=halo();
  const objects=new T.Group();
  scene.add(objects);

  let width=1,height=1,quality='max',kind='overview',spacing=0;
  let time=0,frame=0,last=0,paused=false,dead=false,still=false;
  let hero=null,controller=null,models=[],preview=null,hot=null;
  let pitch=0,yaw=0,zoom=1,tilt=0,pan=0,scale=1,ceremony=0;
  const aim=new V();
  let next,transition=null;
  const point=new V();
  let turning=null, facing=false, frozen=null;
  function clearSnapshot(){
    frozen?.dispose();frozen=null;lens.background=null;
  }
  function center(now=false) {
    next=view(kind,width/height);
    if(now||still){
      camera.position.copy(next.eye);aim.copy(next.target);camera.fov=next.fov;transition=null;
    } else transition={start:performance.now(),eye:camera.position.clone(),target:aim.clone(),fov:camera.fov};
  }
  function resize() {
    clearSnapshot();
    width=canvas.clientWidth||1;height=canvas.clientHeight||1;
    const density=quality==='max'?2:quality==='balanced'?1.25:.85;
    const budget=quality==='max'?5300000:quality==='balanced'?2050000:950000;
    const dpr=Math.min(devicePixelRatio,density,Math.sqrt(budget/(width*height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width,height,false);
    camera.aspect=closeUp.aspect=width/height;
    closeUp.updateProjectionMatrix();
    center(true);
    invalidate();
  }
  function clearObjects(){
    for(const {piece} of models)piece.dispose();
    objects.traverse(c=>{if(c.material?.map===shade)c.material.map=null});
    release(objects);
    models=[];
  }
  function place(items) {
    clearObjects();
    models=mounts(items).map(layout=>mountPiece(layout,shade,invalidate));
    if(models.length)objects.add(...models.map(o=>o.anchor));
    invalidate();
  }
  async function setHero(character) {
    controller?.abort();
    hero?.dispose();hero=null;
    invalidate();
    if(!character)return;
    controller=new AbortController();
    const signal=controller.signal;
    const actor=await createRoomHero(character,{quality,signal,read,compact});
    if(dead||signal.aborted){actor?.dispose();return}
    if(!actor)return;
    hero=actor;
    scene.add(hero.group);
    hero.group.position.set(0,.198,1.21);
    hero.group.rotation.y=actorAngle();
    invalidate();
  }
  function actorAngle(){
    if(hero?.group.children[0]?.isMesh)return 0;
    return facing?-.23:Math.PI-.37;
  }
  function focus(wall) {
    kind=wall;
    tilt=pan=0;scale=1;
    center();invalidate();
  }
  function inspect(item,owner,event,rect) {
    preview?.dispose();preview=null;
    mask.visible=!!item;
    if(!item)clearSnapshot();
    turning=null;
    ceremony=0;pitch=0;yaw=0;zoom=1;
    if(item) {
      preview=createMedal(item,{hero:owner,event,onChange:invalidate});
      lens.add(preview.group);
      spacing=rect;
      if(!still)ceremony=performance.now();
    }
    invalidate();
  }
  function drag(x,y){
    if(preview){turning=null;yaw+=x*.013;pitch=clamp(pitch+y*.011,-1.47,1.47);ceremony=0}
    else{
      pan=clamp(pan-x*10/width,-5,5);
      tilt=clamp(tilt+y*7/height,-2.6,2.8);
    }
    invalidate();
  }
  function magnify(ratio) {
    if(preview)zoom=clamp(zoom*ratio,.68,2.4);
    else scale=clamp(scale*ratio,.86,2.35);
    invalidate();
  }
  function tick(now) {
    frame=0;
    if(dead||paused||document.hidden)return;
    const dt=last?Math.min(.08,(now-last)/1000):0;last=now;
    if(!still)time+=dt;
    if(transition) {
      const k=still?1:clamp((now-transition.start)/960,0,1);
      const t=k*k*(3-2*k);
      camera.position.lerpVectors(transition.eye,next.eye,t);
      aim.lerpVectors(transition.target,next.target,t);
      camera.fov=T.MathUtils.lerp(transition.fov,next.fov,t);
      if(k===1)transition=null;
    }
    camera.zoom=scale;
    camera.lookAt(point.copy(aim).add(new V(pan,tilt,0)));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.clear();
    // In a close-up the room is out of focus. Keep a single dimmed frame in
    // GPU memory and give the frame budget to the moving high relief.
    if(!frozen) {
      if(hero) {
        hero.group.visible=camera.position.z>3.5;
        hero.group.rotation.y=still?actorAngle():T.MathUtils.damp(hero.group.rotation.y,actorAngle(),5,dt);
        if(hero.group.visible)hero.update(time,kind);
      }
      hall.update(time);
      for(const {anchor,piece,r,item} of models) {
        const active=hot===item.id&&!preview;
        piece.group.scale.setScalar(r*(active?1.08:1));
        piece.update(time,active);
        const distance=-point.copy(anchor.position).applyMatrix4(camera.matrixWorldInverse).z;
        point.copy(anchor.position).project(camera);
        const d=r*height*camera.projectionMatrix.elements[5]/distance;
        onFrame(item,(point.x+1)*width/2,(1-point.y)*height/2,d,
          point.z<1&&point.z>0&&(kind==='overview'||kind===item.kind)&&!preview&&!transition);
      }
      if(preview) {
        frozen=new T.WebGLRenderTarget(Math.ceil(canvas.width/3),Math.ceil(canvas.height/3));
        renderer.setRenderTarget(frozen);
        renderer.clear();
        renderer.render(scene,camera);
        renderer.setRenderTarget(null);
        lens.background=frozen.texture;
      } else renderer.render(scene,camera);
    }
    if(preview) {
      renderer.clearDepth();
      if(turning){
        const k=still?1:clamp((now-turning.start)/520,0,1);
        yaw=T.MathUtils.lerp(turning.from,turning.to,k*k*(3-2*k));
        if(k===1)turning=null;
      }
      const bounds=spacing.getBoundingClientRect();
      const offset=canvas.getBoundingClientRect();
      const px=2*4.5*Math.tan(Math.PI/10)/height;
      const t=ceremony&&!still?clamp((now-ceremony)/900,0,1):1;
      const u=1-(1-t)**3;
      preview.group.position.set((bounds.left-offset.left+(bounds.width-width)/2)*px,
        (offset.top-bounds.top+(height-bounds.height)/2)*px+(1-u)*.74,0);
      preview.group.scale.setScalar(zoom*Math.min(bounds.width,bounds.height)*px*.437*(.53+.47*u));
      preview.group.rotation.set(pitch+(still?0:.026*Math.cos(time)),yaw-(1-u)*Math.PI*2,0,'YXZ');
      key.position.x=-2+Math.sin(time*.7)*1.5;
      preview.update(time,true);
      renderer.render(lens,closeUp);
    }
    if(!still)invalidate();
  }
  function invalidate(){
    if(!dead&&!frame&&!document.hidden&&!paused)frame=requestAnimationFrame(tick);
  }
  function visible(){last=0;invalidate()}
  function lost(e){e.preventDefault();onLost()}
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener('visibilitychange',visible);
  canvas.addEventListener('webglcontextlost',lost);
  resize();
  return {
    setHero,place,focus,inspect,drag,magnify,
    hover(id){hot=id;invalidate()},
    flip(){
      turning={start:performance.now(),from:yaw,to:Math.round(yaw/Math.PI+1)*Math.PI};
      pitch=0;ceremony=0;invalidate();
    },
    face(value){facing=value;invalidate()},
    reset(){turning=null;ceremony=0;zoom=scale=1;pitch=yaw=tilt=pan=0;invalidate()},
    replay(){turning=null;yaw=pitch=0;zoom=1;if(!still)ceremony=performance.now();invalidate()},
    setQuality(q){quality=q;hall.quality(q);resize()},
    setStill(value){still=value;invalidate()},
    pause(value){paused=value;last=0;invalidate()},
    dispose(){
      dead=true;cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange',visible);
      canvas.removeEventListener('webglcontextlost',lost);
      controller?.abort();hero?.dispose();preview?.dispose();clearObjects();
      clearSnapshot();hall.dispose();shade.dispose();release(scene);release(lens);
      environment.dispose();renderer.dispose();renderer.forceContextLoss();
    },
  };
}
