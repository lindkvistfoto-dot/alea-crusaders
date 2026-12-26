import {Application} from 'pixi.js';
import {View3D,Container3D,Mesh3D,Geometry3D,DirectionalLight,Quaternion,Vector3} from '@pixi/3d';
import {readStone} from '../initiative/stone.js';
import {jewelMaterial} from '../initiative/material.js';
import motion from '../initiative/motion.json' with {type:'json'};
import {observePixels} from '../initiative/quality.js';
import {faceValues} from './catalog.js';
import {trayPhysics,landing} from './physics.js';
import {models} from './models.js';
import {orientation,tableUp} from './pose.js';

// The tray spans [-1,1] in both dimensions. Try a short range of column
// counts around a square, with a T100 always taking two adjacent places.
// Even a full selection (160 results, 180 dice) takes O(n sqrt(n)).
export function pack(items,inspect=false){
  if(!items.length)return [];
  const widths=items.map(d=>d.sides===100?2:1);
  const side=Math.sqrt(widths.reduce((sum,n)=>sum+n,0));
  let best=Infinity,layout;
  for(let cols=Math.max(2,Math.floor(side*.7));cols<=Math.ceil(side*1.5);cols++){
    const rows=[0];
    for(let i=widths.length-1;i>=0;i--){
      if(rows.at(-1)+widths[i]>cols)rows.push(0);
      rows[rows.length-1]+=widths[i];
    }
    rows.reverse();
    const ys=[0];
    for(let i=1;i<rows.length;i++)
      ys.push(ys[i-1]+((rows[i]-rows[i-1])%2?1.86:2.12));
    const places=rows.flatMap((n,i)=>Array.from({length:n},(_,j)=>({
      x:2.12*(j-(n-1)*.5),y:ys.at(-1)*.5-ys[i]
    })));
    const cost=1+Math.max(...places.map(({x,y})=>Math.hypot(x,y)));
    if(cost<best){
      best=cost;
      layout=places;
    }
  }
  const r=inspect?(layout.length===1 ? .865:.98/best):Math.min(.194,.78/best);
  return layout.map(({x,y})=>({x:x*r,y:y*r,r}));
}

// Only requested models are fetched. A fresh request for the same shape can
// reuse an ongoing download, e.g. when another T6 is added before it finishes.
function stoneLibrary(){
  const sources=new Map();
  async function load(url,source){
    const {signal}=source.controller;
    const response=await fetch(url,{signal});
    if(!response.ok)throw Error('MAX · HTTP '+response.status);
    const data=await response.arrayBuffer();
    if(signal.aborted)return;
    for(const {geometry,name} of readStone(data)){
      source.parts.push({geometry:new Geometry3D(geometry),name,materials:new Map()});
    }
    source.controller=null;
  }
  function prepare(specs){
    const urls=new Set(specs.map(d=>d.url));
    for(const [url,source] of sources){
      if(source.controller&&!urls.has(url)){
        source.controller.abort();
        sources.delete(url);
      }
    }
    return Promise.all([...urls].map(url=>{
      if(!sources.has(url)){
        const source={parts:[],controller:new AbortController()};
        sources.set(url,source);
        source.ready=load(url,source).catch(error=>{
          // A transient failure must be retryable. An aborted request for
          // the same shape may already have been replaced by a newer one.
          if(sources.get(url)===source)sources.delete(url);
          for(const {geometry} of source.parts)geometry.destroy(true);
          throw error;
        });
      }
      return sources.get(url).ready;
    }));
  }
  function create({url,faces},stone){
    const node=new Container3D();
    for(const {geometry,name,materials} of sources.get(url).parts){
      const key=name.startsWith('Gold')?'gold':stone;
      if(!materials.has(key))materials.set(key,jewelMaterial(name,faces[0].goldDepth,stone));
      node.addChild(new Mesh3D({geometry,material:materials.get(key),castShadow:false,receiveShadow:false}));
    }
    return node;
  }
  function dispose(){
    for(const {controller,parts} of sources.values()){
      controller?.abort();
      for(const {geometry,materials} of parts){
        for(const m of materials.values())m.destroy();
        geometry.destroy(true);
      }
    }
    sources.clear();
  }
  return {prepare,create,dispose};
}

// Vault trials and fallback when Ammo is unavailable. The sampled clip
// finishes at identity so the requested engraved face always lands upright.
function tumble(d,t){
  const {node,clip,start,end,x,y,r,q,tmp}=d;
  const local=Math.max(0,t-d.delay);
  const f=Math.min(1,local/.91)*(clip.length-1);
  const a=clip[Math.floor(f)],b=clip[Math.ceil(f)],u=f%1;
  const at=i=>a[i]+(b[i]-a[i])*u;
  const k=Math.min(1,local/.115);
  q.fromArray(a,3).normalize().slerp(tmp.fromArray(b,3).normalize(),u).multiply(end);
  node.quaternion=start&&k<1?start.slerp(q,k,tmp):q;
  const lift=Math.max(0,at(2)-33.2);
  const dx=at(0)*.009,dy=(at(1)+lift*.34)*.009;
  const margin=Math.max(0,1-Math.hypot(x,y)-r);
  const travel=k*Math.min(1,margin/((Math.hypot(dx,dy)+lift*.00075)*r+.00001));
  const size=r*(1+travel*lift*.00075);
  node.scale.set(size,size,size);
  node.position.set(x+r*dx*travel,y+r*dy*travel,lift*.004);
}

// The journal already owns the result. Express Bullet rotations relative
// to the resting pose, so the last sample shows exactly that face.
function follow(d,t,tracks,i,stride){
  const {node,q,tmp,offset,x,y,r,radius}=d;
  const f=Math.max(0,Math.min(t*60,tracks.length/stride-1));
  const a=Math.floor(f)*stride+i*7,b=Math.ceil(f)*stride+i*7;
  const at=k=>tracks[a+k]+(tracks[b+k]-tracks[a+k])*(f%1);
  const u=Math.min(1,Math.max(0,(f-75)/24)),ease=u*u*(3-2*u);
  const lift=Math.max(0,at(2)-.85)*(1-ease);
  const px=at(0)*(1-ease)+x*ease,py=at(1)*(1-ease)+y*ease;
  const zoom=1+.025*lift;
  const clamp=Math.min(1,(1-radius*zoom)/Math.max(.001,Math.abs(px),Math.abs(py)));
  node.position.set(px*clamp,py*clamp,lift*radius);
  node.scale.set(r*zoom,r*zoom,r*zoom);
  node.quaternion=q.fromArray(tracks,a+3).normalize().slerp(tmp.fromArray(tracks,b+3).normalize(),f%1).multiply(offset);
}

export async function makeScene(host,onError){
  const app=new Application();
  const events=new AbortController(),signal=events.signal;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const library=stoneLibrary(),physics=trayPhysics();
  let lastItems,lastPlaces;
  let dice=[],frame,pending,unwatch,pixels,revision=0,sequence=0;
  let inspecting=false,yaw=0,pitch=0,settle;

  function stop(){
    physics.cancel();
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    pending?.resolve(false);
    pending=null;
  }
  function dispose(){
    if(signal.aborted)return;
    events.abort();
    unwatch?.();
    stop();
    for(const {node} of dice)node.destroy({children:true});
    dice=[];
    physics.dispose();
    library.dispose();
    if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});
  }
  function fail(error){
    if(signal.aborted)return;
    pending?.reject(error);
    dispose();
    onError?.(error);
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
    const right=new Vector3(1,0,0),origin=new Vector3();
    view.camera.position.set(0,0,24);
    view.camera.lookAt(origin);
    view.camera.useOrthographic(1,.2,60);
    for(const [color,intensity,x,y,z] of [
      [0xffedd5,3.35,-4,6,6],[0xbbf6ff,1.58,5,1,2],[0xffecbc,3.85,-3,5,-4]
    ]){
      const light=new DirectionalLight({color,intensity});
      view.root.addChild(light);
      light.position.set(x,y,z);
      light.lookAt(origin);
    }
    Object.assign(canvas.style,{width:'100%',height:'100%',display:'block'});
    canvas.setAttribute('aria-hidden','true');
    host.append(canvas);

    function draw(moving=false){
      if(signal.aborted)return;
      if(gl.isContextLost())throw Error('WebGL avbröts');
      const side=Math.min(limit,moving?pixels.motion:pixels.face);
      if(canvas.width!==side)renderer.resize(side,side);
      app.render();
    }
    function repaint(moving=false){
      try{draw(moving)}catch(error){fail(error)}
    }
    function settleDice(){
      for(const {node,x,y,r,end} of dice){
        node.position.set(x,y,0);
        node.scale.set(r,r,r);
        node.quaternion=end;
      }
      draw();
    }
    function tick(now){
      if(!pending)return;
      try{
        const t=(now-pending.time)/1000;
        if(document.hidden||t>=pending.length||reduced.matches){
          settleDice();
          pending.resolve(true);
          pending=null;
          return;
        }
        if(pending.tracks){
          for(let i=0;i<dice.length;i++)follow(dice[i],t,pending.tracks,i,7*dice.length);
        }else for(const d of dice)tumble(d,t);
        draw(true);
        frame=requestAnimationFrame(tick);
      }catch(error){fail(error)}
    }
    canvas.addEventListener('webglcontextlost',()=>fail(Error('WebGL avbröts')),{signal});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&pending){
        cancelAnimationFrame(frame);
        tick(performance.now());
      }
    },{signal});
    unwatch=observePixels(host,sizes=>{
      pixels=sizes;
      if(!pending&&dice.length)repaint();
    });

    async function show(items,stone,{roll=false,inspect=false}={}){
      if(signal.aborted)return false;
      const request=++revision;
      stop();
      inspecting=false;
      let places=pack(items,inspect);
      const specs=items.flatMap(({sides,value},index)=>faceValues(sides,value).map((n,j)=>{
        const [url,faces]=models[sides][j];
        return {index,sides,url,faces,end:orientation(sides,faces.find(f=>f.value===n))};
      }));
      try{
        if(!inspect&&specs.length&&!reduced.matches)physics.prepare();
        await library.prepare(specs);
      }catch(error){
        if(signal.aborted||request!==revision)return false;
        throw error;
      }
      if(signal.aborted||request!==revision)return false;
      let tracks=null;
      if(!inspect){
        if(roll&&!reduced.matches&&!document.hidden&&specs.length){
          tracks=await physics.run(specs,places);
          if(signal.aborted||request!==revision)return false;
          if(tracks)places=landing(specs,places,tracks);
        }else if(lastItems===items)places=lastPlaces;
        lastItems=items;
        lastPlaces=places;
      }
      inspecting=inspect;
      yaw=pitch=0;
      const stagger=Math.min(.013,.12/Math.max(1,specs.length-1));
      for(const [i,spec] of specs.entries()){
        const old=dice[i];
        let node=old?.node;
        const start=old?.url===spec.url?node.quaternion.clone():null;
        if(!old||old.url!==spec.url||old.stone!==stone){
          node?.destroy({children:true});
          node=library.create(spec,stone);
          view.root.addChild(node);
        }
        const {x,y,r:radius}=places[i];
        const r=radius/(spec.sides===10||spec.sides===100?1.075:1);
        const offset=tracks?new Quaternion().fromArray(tracks,tracks.length-7*(specs.length-i)+3)
          .normalize().conjugate().multiply(spec.end):null;
        const clip=motion[(sequence+i)%motion.length];
        dice[i]={...spec,stone,node,x,y,r,radius,offset,clip,start,delay:i*stagger,q:new Quaternion(),tmp:new Quaternion()};
      }
      for(const {node} of dice.splice(specs.length))node.destroy({children:true});
      if(!dice.length||!roll||reduced.matches||document.hidden){
        settleDice();
        return true;
      }
      sequence++;
      return new Promise((resolve,reject)=>{
        pending={resolve,reject,time:performance.now(),tracks,length:tracks?(tracks.length/(7*dice.length)-1)/60:.91+dice.at(-1).delay};
        tick(pending.time);
      });
    }
    function rotate(dx,dy){
      if(!inspecting||!dice.length||pending)return;
      const speed=Math.PI*1.65;
      yaw+=dx*speed;
      pitch=Math.max(-.36,Math.min(.975,pitch+dy*speed*.6));
      for(const {node,sides,end} of dice){
        if(sides===4){
          const q=new Quaternion().setFromAxisAngle(tableUp,yaw).multiply(end);
          node.quaternion=q.premultiply(new Quaternion().setFromAxisAngle(right,pitch)).normalize();
        }else{
          node.quaternion=new Quaternion().setFromEuler({x:dy*speed,y:dx*speed,z:0})
            .multiply(node.quaternion).normalize();
        }
      }
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>repaint(true));
      clearTimeout(settle);
      settle=setTimeout(()=>{cancelAnimationFrame(frame);repaint()},140);
    }
    function pick(u,v){
      // Include the midpoint (1.06 radii) of the two T100 partners.
      return dice.find(({x,y,radius})=>Math.hypot(2*u-1-x,1-2*v-y)<radius*1.061)?.index??-1;
    }
    function bounds(index){
      const parts=dice.filter(d=>d.index===index);
      if(!parts.length)return null;
      const {x,y,radius}=parts[0],halfWidth=(parts.at(-1).x-x)/2;
      return {x:(1+x+halfWidth)/2,y:(1-y)/2,r:(radius+halfWidth)/2};
    }
    return {show,rotate,pick,bounds,dispose};
  }catch(error){dispose();throw error}
}
