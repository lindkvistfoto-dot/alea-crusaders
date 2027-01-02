import {expect,it,vi} from 'vitest';
import {Container3D,FlatMaterial,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {Texture} from 'pixi.js';
import {models174} from '../dev-tests/prometheus-173/models174.js';
import {groundPose} from '../features/map/prometheus/gaia-footing.js';
import {makeMaterial} from '../features/map/prometheus/lyra-139/shader.js';
import {compactHairMaterial} from '../features/map/prometheus/lyra-139/hair.js';

const group=(children,visible=true)=>({visible,children});
const mesh=(triangles,visible=true)=>({...group([],visible),geometry:{indices:new Uint16Array(triangles*3)},
  material:{},castShadow:true});
const models=['lyra','astrid','evalin','guard','guard','fire'];
it.each(['actorsOff','lyraOff','astridOff','evalinOff','guardOff','fireOff'])(
  'D %s isolates the selected skinned meshes and their proxies for one submission',variant=>{
    const trial=models174(variant);
    const items=models.map((model,id)=>({model,id,shown:true}));
    const parts=items.map(p=>{
      const body=mesh(5),shield=mesh(1),inactive=mesh(2,false),light=group([]),shadowProxy=mesh(15);
      const node=group([body,group([shield]),inactive,light,shadowProxy]);
      trial.inspectActor({node,shadowProxy},p);
      expect(body.visible).toBe(true);
      return {node,body,shield,inactive,light,shadowProxy};
    });
    const sample={drawn:6,triangles:36};
    trial.beforeRender(null,null,items,{},sample);
    let remaining=0;
    for(let i=0;i<items.length;i++){
      const {node,body,shield,inactive,light,shadowProxy}=parts[i];
      const show=variant!=='actorsOff'&&variant!==items[i].model+'Off';
      if(show)remaining++;
      expect([node.visible,light.visible,items[i].shown,body.castShadow]).toEqual([true,true,true,true]);
      expect([body.visible,shield.visible,inactive.visible,shadowProxy.visible]).toEqual([show,show,false,show]);
    }
    expect(sample).toEqual({drawn:remaining,triangles:6*remaining});
    expect(trial.stats()).toMatchObject({applied:true,originalTriangles:36,hiddenTriangles:36-sample.triangles});
    trial.afterRender();
    expect(parts.every(d=>d.body.visible&&d.shield.visible&&d.shadowProxy.visible&&!d.inactive.visible)).toBe(true);
    trial.destroy();
  });

it('D preserves Lyra’s shape, packed hair fetch and current pose, without changing her shared materials',()=>{
  const poseMap=new Texture(),hairMap=new Texture();
  const material=id=>makeMaterial(id,poseMap,Texture.WHITE,Texture.WHITE,Texture.WHITE,'weft',true,true);
  const source=material('hair');
  const hair=compactHairMaterial({hairData:{texture:hairMap,start:43}},source);
  const cloak=material('cloak');
  const skin=new Material3D({vertexColors:true,doubleSided:true,alphaMode:'blend',alpha:.1});
  const geometry=new Geometry3D({positions:new Float32Array([0,0,0,1,1,1,2,2,2]),indices:new Uint16Array([0,1,2])});
  const node=new Container3D(),p={id:'lyra',model:'lyra'};
  const parts=[cloak,hair,skin,skin].map(material=>node.addChild(new Mesh3D({geometry,material})));
  const trial=models174('plainMaterials');
  const sample={triangles:4};
  function draw(){
    trial.inspectActor({node},p);
    trial.beforeRender(null,null,[p],{},sample);
  }
  draw();
  expect(sample.triangles).toBe(4);
  expect(trial.stats()).toMatchObject({applied:true,plainTriangles:4,hiddenTriangles:0});
  const [dress,locks,flat,shared]=parts.map(mesh=>mesh.material);
  expect(parts.every(mesh=>mesh.geometry===geometry)).toBe(true);
  expect(dress.extraBits[0]).toMatchObject({level:'shape',attributes:cloak.extraBits[0].attributes});
  expect(dress.textures.poseMap).toBe(poseMap);
  expect(dress.state.blend).toBe(cloak.state.blend);
  expect(dress.state.depthMask).toBe(cloak.state.depthMask);
  expect(dress.extraBits[1].gpu.fragment).toBeUndefined();
  expect(cloak.extraBits[1].gpu.fragment.end.length).toBeGreaterThan(0);
  expect(locks.extraBits[0].gpu.vertex).toEqual(hair.extraBits[0].gpu.vertex);
  expect(locks.textures.baseColor).toBe(hairMap);
  expect(locks.data.startPoint).toBe(43);
  expect(flat).toBeInstanceOf(FlatMaterial);
  expect(flat).toBe(shared);
  expect(flat.state.culling).toBe(skin.state.culling);
  expect(flat.alphaMode).toBe(skin.alphaMode);
  trial.afterRender();
  expect(parts[0].material).toBe(cloak);
  cloak.data.side139=-1;
  draw();
  expect(parts[0].material).toBe(dress);
  expect(dress.data.side139).toBe(-1);
  trial.destroy();trial.destroy();
  expect(parts[1].material).toBe(hair);
  expect(dress.destroyed).toBe(true);
  expect([hair,cloak,poseMap,hairMap].some(m=>m.destroyed)).toBe(false);
  node.destroy({children:true,geometry:true,material:true});
  source.destroy();poseMap.destroy();hairMap.destroy();
});

it('G resolves the same sloping bed once per pair and gives each rig the original height and sole support',()=>{
  const surface=vi.fn((x,z)=>.4*x-.08*z);
  const actor={id:'a',model:'guard',x:10,y:15,angle:.5,kit:'left-weapon',target:true,kind:'down',t:2};
  const trial=models174('sharedGround'),pair=trial.beginPair();
  const map=pair.map(surface,actor,2);
  surface.mockClear();
  const lens=pair.lens(surface,{...actor},2);
  expect(surface).not.toHaveBeenCalled();
  expect(lens).not.toBe(map);
  const expected=groundPose(surface,actor,2);
  expect([lens.y,lens.pitch,lens.height(.1,.2),lens.foot(.1,.2)]).toEqual(
    [expected.y,expected.pitch,expected.height(.1,.2),expected.foot(.1,.2)]);
  expect(trial.stats()).toMatchObject({applied:true,mapContacts:1,lensContacts:1,sharedContacts:1,fallbackContacts:0});
  const next=trial.beginPair();
  surface.mockClear();
  next.lens(surface,actor,2);
  expect(surface).toHaveBeenCalled();
  expect(trial.stats()).toMatchObject({sharedContacts:1,fallbackContacts:1});
  trial.destroy();
});

it('G rejects a different GAIA sampler, radius, actor, mirror, flight state or pose even if an object is reused',()=>{
  const trial=models174('sharedGround'),pair=trial.beginPair();
  const surface=vi.fn((x,z)=>x+z);
  const p={id:'e',model:'evalin',x:8,y:4,data:{mirror:false}};
  pair.map(surface,p,2);
  expect(pair.lens(()=>.25,p,2).y).toBe(.25);
  expect(pair.lens(surface,p,1).y).toBe(12);
  for(const delta of [{id:'b'},{model:'astrid'},{angle:1},{dx:.1},{target:true},{kit:'left-dual'}]){
    surface.mockClear();
    pair.lens(surface,{...p,...delta},2);
    expect(surface).toHaveBeenCalled();
  }
  p.data.mirror=true;
  expect(pair.lens(surface,p,2).height(1,0)).toBe(-1);
  p.data.mirror=false;
  expect(pair.lens(surface,{...p,lift:1},2)).toBeUndefined();
  expect(pair.lens(surface,{...p,visual:{dataset:{icarus:'air'}}},2)).toBeUndefined();
  expect(trial.stats()).toMatchObject({applied:false,sharedContacts:0,fallbackContacts:9});
  trial.destroy();
});
