import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {coveragePlan} from '../features/map/prometheus/mobile-frame.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {maxHair,overviewIndices} from '../features/map/prometheus/max-hair.js';

function setup(){
  const {plan,reset}=coveragePlan();
  const rect={w:800,h:800,r:1,cx:0,cy:0,room:{},cam:{ortho:true,mode:'map',k:32,cw:400,ch:400,s:1,c:0,tx:0,tz:1}};
  const items=[{id:'p',model:'astrid',x:0,y:0,shown:true,kit:'left',visual:{}},
    {id:'q',model:'guard',x:2,y:0,shown:true,visual:{}}];
  return {rect,items,reset,read:()=>plan(items,rect),continuous:()=>new Uint32Array(plan(items,rect).data)[1]};
}

it.each([
  f=>f.items.pop(),f=>f.items[0].kit='right',f=>f.items[1].shown=false,
  f=>f.items[1].visual={},f=>f.items[0].id='changed',f=>f.rect.room={},
  f=>f.items[0].moving=true,f=>f.items[0].target=true,f=>f.items[0].cue={},
  f=>f.rect.cam.k++,f=>f.rect.cx++,f=>f.rect.w++,f=>f.reset()
])('cannot reuse pixels across scene or ownership changes (%#)',mutate=>{
  const f=setup();
  expect(f.continuous()).toBe(0);
  expect(f.continuous()).toBe(1);
  mutate(f);
  expect(f.continuous()).toBe(0);
});

it('samples only projected visible figures and drops history on a close-up',()=>{
  const f=setup();
  f.items[1].x=-99;
  const {data,visible}=f.read();
  expect(visible).toEqual([f.items[0]]);
  expect([...new Float32Array(data,16,2)]).toEqual([400,400]);
  f.rect.cam.mode='portrait';
  expect(f.read()).toBeUndefined();
  f.rect.cam.mode='map';
  expect(f.continuous()).toBe(0);
});

it('distinguishes anonymous guards, omits private labels and ignores delayed reports',()=>{
  const m=frameMeter();
  m.start();
  const actors=[{id:'private1',model:'guard'},{id:'private2',model:'guard'},{id:'private3',model:'private'}];
  const a=m.sceneSample('idle',null,0,60);
  a.coverage(actors,3,0,0);
  a.coverage(actors,1,2,1);
  const report=m.stop();
  expect(report.coverage).toEqual({samples:2,held:1,rows:[
    {model:'guard',samples:2,empty:0,loss:0},{model:'guard',samples:2,empty:1,loss:1}]});
  expect(JSON.stringify(report)).not.toContain('private');
  m.start();a.coverage(actors,1,2,1);
  expect(m.snapshot().coverage).toBeUndefined();
  m.stop();
});

it('does not bridge adjacent strands, including short strands and an uneven final segment',()=>{
  const a=overviewIndices([2,33,3],Uint16Array);
  expect([...a.slice(0,6)]).toEqual([0,2,1,1,2,3]);
  expect([...a.slice(6,12)]).toEqual([4,10,5,5,10,11]);
  expect([...a.slice(-18,-12)]).toEqual([64,68,65,65,68,69]);
  expect([...a.slice(-6)]).toEqual([72,74,73,73,74,75]);
});

it('restores every index at close range and avoids repeated switches near the threshold',()=>{
  const root=new Container3D(),hair=maxHair(root,true);
  const data=new Uint8Array(18+33*17);
  data.set([72,57,52,49,1,0,0,0,33,0,0,0,0,0,0,0,33,0]);
  const mesh=hair.add(data.buffer);
  const full=mesh.geometry.indices;
  const zoom=k=>hair.detail({cam:{ortho:true,mode:'map',ch:400,k},h:800});
  zoom(40);
  expect(mesh.geometry.indices.length).toBe(66);
  zoom(51);
  expect(mesh.geometry.indices.length).toBe(66);
  zoom(60);
  expect(mesh.geometry.indices).toBe(full);
  zoom(51);
  expect(mesh.geometry.indices).toBe(full);
  zoom(40);hair.detail({cam:{mode:'duel'}});
  expect(mesh.geometry.indices).toBe(full);
  root.destroy({children:true,geometry:true,material:true});
});
