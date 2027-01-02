import {expect,it} from 'vitest';
import {Container3D,RenderPassBit} from '@pixi/3d';
import {landscape174} from '../dev-tests/prometheus-173/landscape174.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {boardProfile} from '../features/map/prometheus/quality.js';

const group=(children,x=0,y=0,z=0)=>({children,position:{x,y,z}});
function mesh(label,positions=[-.25,0,-.2, .25,0,-.2, 0,0,.25]){
  const buffer={data:new Float32Array([1,1,1,.75, 1,1,1,.75, 1,1,1,.75])};
  return {...group([]),label,visible:true,castShadow:true,receiveShadow:true,
    geometry:{positions:new Float32Array(positions),indices:new Uint16Array([0,1,2]),attributes:{aColor:{buffer}}}};
}
const morning={timeOfDay:'morning'};

it.each([
  ['groundOff',[0,1,2]],['plantsOff',[3,4]],['objectsOff',[5,6,7,8]],['gaiaOff',[0,1,2,3,4,5,6,7,8]]
])('C %s cuts only the named village layer, through culling and cleanup',(variant,off)=>{
  const leaves=['soil','paving','bedrock','ivy','undergrowth','masonry','charred beams','wrought iron',
    'broken wheel'].map(name=>mesh(name==='bedrock'?'gaia/bedrock':'GAIA MAX · '+name));
  const other=mesh('actor'),root=group([group(leaves),other]);
  const soil=leaves[0].geometry.positions;
  const trial=landscape174(variant);
  const draw=()=>trial.beforeRender(null,root,[],morning);
  draw();
  expect(trial.stats()).toMatchObject({applied:true,layers:{ground:3,plants:2,objects:4},hidden:off.length});
  leaves[off[0]].visible=true;
  draw();
  leaves.forEach((m,i)=>{
    expect(m.visible).toBe(!off.includes(i));
    expect(m.castShadow).toBe(!off.includes(i));
  });
  expect(other.visible).toBe(true);
  expect(leaves[0].geometry.positions).toBe(soil);
  trial.destroy();
  expect(leaves.every(m=>m.visible&&m.castShadow)).toBe(true);
});

it('F projects actual elevated geometry along the sun without mutating shared buffers or moving casters',()=>{
  const soil=mesh('GAIA MAX · soil',[.49,0,1.5, 1.48,0,1.41, 2,0,1]);
  const canopy=mesh('GAIA MAX · masonry'),grass=mesh('GAIA MAX · undergrowth'),actor=mesh('actor');
  const floor=group([group([soil],-7.5,0,-7.5)],7.5,0,7.5);
  const root=group([floor,group([canopy],1,1,1),grass,actor],-6,0,-8);
  const {buffer}=soil.geometry.attributes.aColor,original=buffer.data;
  const trial=landscape174('bakedSun');
  const draw=rect=>trial.beforeRender(null,root,[],rect);
  draw(morning);
  const tinted=buffer.data;
  expect(tinted[0]).toBeLessThan(1);
  expect(tinted[3]).toBe(.75);
  expect(tinted[4]).toBe(1);
  expect(original[0]).toBe(1);
  expect(trial.stats()).toMatchObject({visualCandidate:true,applied:true,staticCasters:2,shadedVertices:1,
    colorBytes:original.byteLength});
  expect([soil,canopy,grass,actor].map(m=>m.castShadow)).toEqual([false,false,true,true]);
  expect(soil.receiveShadow).toBe(true);
  root.position.x=2;
  canopy.castShadow=true;
  draw(morning);
  expect(canopy.castShadow).toBe(false);
  expect(buffer.data).toBe(tinted);
  draw({timeOfDay:'afternoon'});
  expect(buffer.data[0]).toBe(1);
  expect(buffer.data[4]).toBeLessThan(1);
  trial.destroy();
  expect(buffer.data).toBe(original);
  expect(soil.castShadow&&canopy.castShadow).toBe(true);
});

it('does not claim a missing village, and releases a replaced one with its prior visibility',()=>{
  const trial=landscape174('gaiaOff'),old=mesh('gaia/masonry'),culled=mesh('gaia/bedrock');
  culled.visible=false;
  const root=group([old,culled]);
  trial.beforeRender(null,null,[],morning);
  expect(trial.stats().applied).toBe(false);
  trial.beforeRender(null,root,[],morning);
  expect(old.visible).toBe(false);
  root.children=[mesh('other')];
  trial.beforeRender(null,root,[],morning);
  expect(old.visible).toBe(true);
  expect(culled.visible).toBe(false);
  expect(trial.stats().applied).toBe(false);
  trial.destroy();
});

it('preserves actual GAIA footing, colour buffers and Pixi pass masks after both trials',()=>{
  const view={root:new Container3D()},terrain=roomGeometry(view,boardProfile('real3d'));
  const open=village.cells.find(c=>c.kind==='open'),ruin=village.cells.find(c=>c.kind==='ruin');
  const room={village:{floor:true,cells:[open,ruin]}};
  const rect={...morning,room,cam:{},r:1,cx:7.5,cy:7.5,scenery:{terrain:'3d',objects:'3d'}};
  const foot=terrain.prepare(rect),height=foot(open.x,open.z),root=terrain.terrainGroup;
  const meshes=[];
  function collect(node){
    if(node.geometry)meshes.push(node);
    else node.children.forEach(collect);
  }
  collect(root);
  const masks=meshes.map(m=>m.renderPassMask);
  const colors=meshes.map(m=>m.geometry.attributes.aColor.buffer.data);
  expect(Number.isFinite(height)).toBe(true);
  const draw=trial=>trial.beforeRender(view,root,[],rect);
  try{
    const hide=landscape174('gaiaOff');
    draw(hide);
    expect(meshes.every(m=>!m.visible&&!m.renderPassMask)).toBe(true);
    expect(terrain.prepare(rect)(open.x,open.z)).toBe(height);
    hide.destroy();
    expect(meshes.map(m=>m.renderPassMask)).toEqual(masks);
    const trial=landscape174('bakedSun');
    draw(trial);
    expect(trial.stats().shadedVertices).toBeGreaterThan(0);
    for(const m of meshes){
      expect(m.visible).toBe(true);
      expect(!!(m.renderPassMask&RenderPassBit.SHADOW)).toBe(m.label.endsWith('undergrowth'));
    }
    expect(terrain.prepare(rect)(open.x,open.z)).toBe(height);
    trial.destroy();
    expect(meshes.map(m=>m.renderPassMask)).toEqual(masks);
    meshes.forEach((m,i)=>expect(m.geometry.attributes.aColor.buffer.data).toBe(colors[i]));
  }finally{terrain.destroy();}
});
