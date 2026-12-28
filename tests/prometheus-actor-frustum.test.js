import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {Container3D,Material3D,Mesh3D,PlaneGeometry,RenderPassBit} from '@pixi/3d';
import {outsideBoard,setOffscreen,setShadowVisibility} from '../features/map/prometheus/actor-frustum.js';
import {environment} from '../features/map/prometheus/pixi-environment.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';
import {presets} from '../features/map/prometheus/quality.js';
import {shot} from '../dev-tests/gaia-140/trial.js';

const profile=presets.max3d.pixi;
const hero={model:'astrid',id:'a',r:1,x:0,y:0,t:0,kit:'right-dual'};
function lens(pitch,yaw=0,mode='fight',size=15/4.66,x=4.7,y=8,w=756,h=756){
  const map={clientWidth:w,clientHeight:h,viewBox:{baseVal:{width:size,height:size,x,y}}};
  return framing(map,[hero],profile,mode,null,null,yaw,{pitch,dpr:1});
}

it('keeps actors, spells, flights and attacks without a known resting envelope',()=>{
  const rect=lens(20),far={x:10,y:0,z:0};
  expect(outsideBoard(hero,rect,far)).toBe(true);
  for(const override of [{motion:'air-path'},{airId:'cast'},{lift:.2},{gait:{}},{visual:{dataset:{icarus:'air'}}},
    {travel:{}},{active:true},{target:true},{t:1.3},{incoming:true},{moving:true},{cue:{}},{kind:'down'},
    {model:'fire'},{model:'grave'},{model:'guard'},{model:'new'},{model:'lyra',data:{clip:'idle',preparation:{}}},
    {model:'lyra',data:{clip:'fire',charge:1}},{model:'evalin',data:{clip:42}},{model:'evalin',data:{clip:0,walk:[.1,1]}}])
    expect(outsideBoard({...hero,...override},rect,far)).toBe(false);
  for(const c of [undefined,{},lens(90).cam,{...rect.cam,near:true},{...rect.cam,face:true}])
    expect(outsideBoard(hero,{...rect,cam:c},far)).toBe(false);
  expect(outsideBoard(hero,{...rect,principals:1},far)).toBe(false);
});

it('never cuts a sampled part inside the viewport through a turn, a resize or a change of projection',()=>{
  let outside=0,overlap=0;
  for(const [actor,radius,bottom,top] of [
    [hero,1.08,-.45,2.85],
    [{model:'evalin',data:{clip:0}},1.23,-.45,2.15],
    [{model:'lyra',data:{clip:'idle'}},2.18,-.7,3.7]
  ])for(const mode of ['fight','map'])for(const pitch of [20,43,80])for(const w of [525,756,1100]){
    for(let i=0;i<24;i++){
      const rect=lens(pitch,i*Math.PI/12,mode,15/4.66,4.7,8,w,756),{cam}=rect;
      for(const x of [-7,-4,-2,0,2,4,7])for(const z of [-5,0,5]){
        const y=.18*Math.sin(x+z),skip=outsideBoard(actor,rect,{x,y,z});
        if(skip)outside++;
        const [u,v]=project(cam,x,y,z);
        const feetOutside=u<0||u>cam.cw||v<0||v>cam.ch;
        for(const up of [bottom,(bottom+top)/2,top])for(let j=0;j<16;j++){
          const a=j*Math.PI/8;
          const [px,py]=project(cam,x+radius*Math.cos(a),y+up,z+radius*Math.sin(a));
          if(px<0||px>cam.cw||py<0||py>cam.ch)continue;
          if(feetOutside)overlap++;
          if(skip)throw Error('Clipped visible extent '+[mode,pitch,i,x,y,z,up,j]);
        }
      }
    }
  }
  expect(outside).toBeGreaterThan(1000);
  expect(overlap).toBeGreaterThan(1000);
});

it('skips remote resting heroes in the 466% Lyra orbit while retaining every edge overlap',()=>{
  const counts=[0,0],steps=360,span=15/4.66;
  const duck={model:'evalin',data:{clip:0}};
  for(let i=0;i<steps;i++){
    const rect=lens(20,i*Math.PI/180,'fight',span,4*Math.sqrt(3)-span/2,6-span/2);
    if(outsideBoard(hero,rect,{x:1.5*Math.sqrt(3),y:0,z:-1.5}))counts[0]++;
    if(outsideBoard(duck,rect,{x:3*Math.sqrt(3),y:0,z:0}))counts[1]++;
  }
  expect(counts[0]).toBeGreaterThan(110);
  expect(counts[1]).toBeGreaterThan(220);
});

it('restores only the memberships that this rig gave up',()=>{
  const active={renderPassMask:RenderPassBit.OPAQUE,disablePass:vi.fn(),enablePass:vi.fn()};
  const disabled={...active,renderPassMask:RenderPassBit.SHADOW,enablePass:vi.fn()};
  const slot={actor:{node:{children:[disabled,{children:[active]}]}}};
  for(let i=0;i<3;i++)setOffscreen(slot,true);
  for(let i=0;i<3;i++)setOffscreen(slot,false);
  expect(active.disablePass.mock.calls).toEqual([['opaque']]);
  expect(active.enablePass.mock.calls).toEqual([['opaque']]);
  expect(disabled.enablePass).not.toHaveBeenCalled();
});

it('retains a shadow crossing the viewport and restores only its own casters on day or pose changes',()=>{
  const node=new Container3D(),slot={actor:{node}},rect=lens(43);
  const mesh=castShadow=>new Mesh3D({castShadow,geometry:new PlaneGeometry(),material:new Material3D()});
  const body=node.addChild(mesh(true));
  const nested=node.addChild(new Container3D());
  const weapon=nested.addChild(mesh(true));
  const hair=nested.addChild(mesh(false));
  const before=[body,weapon,hair].map(m=>m.renderPassMask);
  const pos={x:-3.5,y:.1,z:0};
  expect(outsideBoard(hero,rect,pos)).toBe(true);
  setOffscreen(slot,true);
  for(const timeOfDay of ['morning','morning','evening','morning']){
    setShadowVisibility(slot,hero,{...rect,timeOfDay},pos);
    expect(body.castShadow).toBe(timeOfDay==='evening');
    expect(weapon.castShadow).toBe(timeOfDay==='evening');
    expect(hair.castShadow).toBe(false);
    expect(body.renderPassMask&RenderPassBit.OPAQUE).toBe(0);
  }
  for(const pose of [{active:true},{motion:'walk'},{lift:.1},{scale:2},{model:'fire'}]){
    setShadowVisibility(slot,{...hero,...pose},rect,pos);
    expect(weapon.castShadow).toBe(true);
    setShadowVisibility(slot,hero,rect,pos);
    expect(weapon.castShadow).toBe(false);
  }
  setOffscreen(slot,false);
  expect([body,weapon,hair].map(m=>m.renderPassMask)).toEqual(before);
  node.destroy({children:true,geometry:true,material:true});
});

it('never drops a sampled directional shadow inside the viewport through an orbit, including raised receivers',()=>{
  const duck={model:'evalin',data:{clip:0}};
  // In the morning the shadow from Evalin moves towards the centre in x
  // but passes below the screen before crossing the right edge.
  const pos={x:3*Math.sqrt(3),y:.1,z:0};
  expect(outsideBoard(duck,lens(20),pos,environment('morning').dir)).toBe(true);
  expect(outsideBoard(duck,lens(20),{...pos,y:NaN},environment('morning').dir)).toBe(false);
  let retained=0,skipped=0;
  for(const phase of ['morning','evening','night']){
    const sun=environment(phase).dir;
    for(const mode of ['map','fight'])for(const pitch of [20,80])for(let i=0;i<36;i++){
      const rect=lens(pitch,i*Math.PI/18,mode);
      for(const [actor,x,z,top,r] of [[hero,1.5*Math.sqrt(3),-1.5,2.85,1.1],[duck,3*Math.sqrt(3),0,2.15,1.25]]){
        const pos={x,y:.1,z};
        if(!outsideBoard(actor,rect,pos))continue;
        const skip=outsideBoard(actor,rect,pos,sun);
        if(skip)skipped++;
        for(const y of [0,top*.5,top])for(let j=0;j<12;j++)for(const receiver of [-1,-.008,.34,1]){
          const d=(pos.y+y-receiver)/sun[1];
          if(d<0)continue;
          const a=j*Math.PI/6;
          const [u,v]=project(rect.cam,x+r*Math.cos(a)-sun[0]*d,receiver,z+r*Math.sin(a)-sun[2]*d);
          if(u<0||u>rect.cam.cw||v<0||v>rect.cam.ch)continue;
          if(skip)throw Error('Clipped shadow '+[phase,mode,pitch,i,j,actor.model,y,receiver]);
          retained++;
        }
      }
    }
  }
  expect(retained).toBeGreaterThan(0);
  expect(skipped).toBeGreaterThan(0);
});

function inventory(root){
  const masks=new Map();
  let shadow=0,opaque=0;
  function visit(node){
    if(!node.visible)return;
    const g=node.geometry;
    if(g){
      const triangles=g.originalTriangles??g.indices.length/3,mask=node.renderPassMask;
      masks.set(node,mask);
      if(mask&RenderPassBit.SHADOW)shadow+=triangles;
      if(mask&RenderPassBit.OPAQUE)opaque+=triangles;
    }
    for(const child of node.children||[])visit(child);
  }
  visit(root);
  return {masks,shadow,opaque};
}

it('casts only Evalin’s rig proxy and equipped spear in 151, then restores them after an offscreen slot is reused',async()=>{
  const root=new Container3D(),control=new AbortController();
  const models=battleModels({root},control.signal,{...profile,board151:true});
  const rect=lens(43,0,'fight',4,-2,-2);
  const duck={id:'e',model:'evalin',x:0,y:0,r:1,angle:0,t:0,kind:'miss',
    data:{clip:0,t:1.5,armed:true,mirror:false}};
  const sample={drawn:0,triangles:0};
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
  try{
    await vi.waitFor(()=>expect(models.update([duck],rect)).toHaveLength(1),{timeout:80000});
    models.update([duck],rect,sample);
    const before=inventory(root),{SHADOW,OPAQUE}=RenderPassBit;
    const proxies=[],weapons=[],bodies=[];
    for(const mesh of before.masks.keys()){
      if(mesh.label==='shadow/evalin')proxies.push(mesh);
      else if(mesh.label.startsWith('spear/'))weapons.push(mesh);
      else bodies.push(mesh);
    }
    expect(proxies).toHaveLength(1);
    expect(proxies[0].renderPassMask).toBe(SHADOW);
    expect(weapons.length).toBeGreaterThan(0);
    for(const mesh of weapons)expect(mesh.renderPassMask).toBe(OPAQUE|SHADOW);
    expect(bodies.length).toBeGreaterThan(0);
    for(const mesh of bodies)expect(mesh.renderPassMask).toBe(OPAQUE);
    expect(sample.triangles).toBe(before.opaque);
    // MAX 136 with plumage vs the smaller rig 42, plus the same spear.
    expect(before.opaque).toBe(9702996+11760+2580);
    expect(before.shadow).toBe(74561+2580);

    duck.data.armed=false;
    models.update([duck],rect);
    const unarmed=inventory(root);
    expect(unarmed.shadow).toBe(proxies[0].geometry.indices.length/3);
    expect(before.shadow-unarmed.shadow).toBe(before.opaque-unarmed.opaque);
    expect(before.shadow).toBeGreaterThan(unarmed.shadow);

    duck.data.armed=true;
    duck.x=-4;
    models.update([duck],rect,sample);
    expect(inventory(root)).toMatchObject({shadow:0,opaque:0});
    expect(sample.culledTriangles).toBe(before.opaque);
    expect(sample.culledShadowTriangles).toBe(before.shadow);
    models.update([],rect);
    models.update([{...duck,id:'reused',x:0}],rect,sample);
    const after=inventory(root);
    expect(sample.culledShadowTriangles).toBe(0);
    expect(after.shadow).toBe(before.shadow);
    expect(after.opaque).toBe(before.opaque);
    for(const [mesh,mask] of before.masks)expect(after.masks.get(mesh)).toBe(mask);
  }finally{models.destroy();control.abort();vi.unstubAllGlobals();}
},120000);

it('keeps the same MAX casters and restores their main passes on re-entry and slot reuse',async()=>{
  const root=new Container3D(),control=new AbortController();
  const models=battleModels({root},control.signal,profile);
  const {actors}=shot({view:'20',w:756,h:756,light:'morning',party:true,orb:false,flame:false});
  const rect=lens(20),wide=lens(20,0,'fight',15,0,0);
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
  try{
    await vi.waitFor(()=>expect(models.update(actors,wide)).toHaveLength(7),{timeout:80000});
    const before=inventory(root),sample={triangles:0,drawn:0};
    const ready=models.update(actors,rect,sample);
    const close=inventory(root);
    expect(ready).toHaveLength(7);
    expect(ready.every(p=>p.shown)).toBe(true);
    expect(before.shadow).toBeGreaterThan(24000000);
    expect(close.shadow).toBe(before.shadow);
    expect(before.opaque-close.opaque).toBeGreaterThan(19000000);
    expect(sample.culledTriangles).toBe(before.opaque-close.opaque);
    expect(sample.culledActors).toBe(2);
    expect(sample.drawn).toBe(7);
    expect(sample.triangles).toBeGreaterThan(30000000);
    for(const [mesh,mask] of close.masks)expect(mask&RenderPassBit.SHADOW).toBe(before.masks.get(mesh)&RenderPassBit.SHADOW);
    for(const reuse of [false,true]){
      if(reuse){
        models.update(actors,rect);
        models.update([],rect);
      }
      const items=reuse?actors.map(p=>({...p,id:p.id+'-2'})):actors;
      if(reuse)await vi.waitFor(()=>expect(models.update(items,wide)).toHaveLength(7),{timeout:30000});
      models.update(items,wide,sample);
      const back=inventory(root);
      expect(sample.culledActors).toBe(0);
      expect(back.opaque).toBe(before.opaque);
      expect(back.shadow).toBe(before.shadow);
      if(!reuse)for(const [mesh,mask] of before.masks)expect(back.masks.get(mesh)).toBe(mask);
    }
  }finally{models.destroy();control.abort();vi.unstubAllGlobals();}
},120000);
