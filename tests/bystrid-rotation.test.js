import {expect,it} from 'vitest';
import {encounter,assess,mount,yawAt,size,passes,label,trialRoom} from '../dev-tests/bystrid-rotation/trial.js';
import {firePreparation} from '../features/map/prometheus/magic-events.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';

it('keeps eight unique actors on open cells and a genuine prepared fire spell',()=>{
  const trial=encounter();
  const {actors,room,actions}=trial;
  expect(actors).toHaveLength(8);
  expect(new Set(actors.map(a=>a.q+','+a.r)).size).toBe(8);
  expect(actors.every(a=>room.village.cells.some(p=>p.kind==='open'&&a.q===p.q&&a.r===p.r))).toBe(true);
  expect(firePreparation(actions[0])).toBe('orb');
  expect(actions[0].combatant_id).toBe(trial.fight.active_actor_id);
  expect(room.village.floor).toBe(true);
  const nodes=[];
  function element(tag){
    const attrs={};
    const node={tag,attrs,append(){},setAttribute(key,value){attrs[key]=value;}};
    nodes.push(node);return node;
  }
  const map={...element('svg'),replaceChildren(){nodes.length=0;},ownerDocument:{createElementNS:(_,tag)=>element(tag)}};
  for(const zoom of [1,2,4.66]){
    mount(map,trial,zoom);
    expect(nodes.filter(n=>n.attrs['data-token-id'])).toHaveLength(8);
    expect(nodes.filter(n=>n.attrs['data-casting-id']==='spell')).toHaveLength(1);
    expect(nodes.filter(n=>n.attrs['data-summon-pose']!=null)).toHaveLength(1);
    expect(+map.attrs.viewBox.split(' ')[2]).toBeCloseTo(size/zoom);
  }
  expect(yawAt(7500,15000)).toBeCloseTo(Math.PI);
  expect(yawAt(18000,15000)).toBeCloseTo(2*Math.PI);
});

it('counts skipped opaque geometry once per submitted frame without changing model totals',async()=>{
  const meter=frameMeter();
  meter.start();
  for(let i=0;i<120;i++){
    const sample=meter.sceneSample('action',undefined,i*1000/60,60);
    Object.assign(sample,{camera:'fight',triangles:100,drawn:8,
      culledActors:i%2,culledTriangles:i%2*30});
    meter.sceneFrame(sample,'WebGPU',1888,1888,8);
    meter.sceneFrame(sample,'WebGPU',1888,1888,8);
  }
  const report=await meter.finish();
  expect(report.scene[0]).toMatchObject({frames:120,culledFrames:60,peakCulledActors:1,
    peakCulledTriangles:30,totalCulledTriangles:1800,triangles:100});
  meter.start();
  expect(meter.stop().scene).toEqual([]);
  const run={actors:8,dual:false,max:false,duration:2000};
  expect(assess(report,run)).toBe('Inom testgränserna');
  expect(assess(report,{...run,duration:15000})).toContain('kort');
  run.dual=true;
  expect(assess(report,run)).toContain('Kamera 2');
  report.camera2={frames:100,profiles:[{mode:'real3d',software:false}]};
  expect(assess(report,{...run,max:true})).toContain('Kamera 2');
  expect(assess(report,run)).toBe('Inom testgränserna');
  report.scene[0].software=true;
  expect(assess(report,run)).toBe('Mjukvarurendering');
});

it('covers every terrain, eight-actor board and close-up exactly once',()=>{
  const all=passes('all');
  expect(all).toHaveLength(27);
  const names=new Set(all.map(({terrain,quality,lens})=>[terrain,quality,lens].map(label).join('-')));
  const tiers=['BAS','3D','MAX'];
  for(const a of tiers)for(const b of tiers)for(const c of tiers)expect(names.has([a,b,c].join('-'))).toBe(true);
  for(const quality of ['base3d','real3d','max3d'])expect(all.filter(p=>p.quality===quality)).toHaveLength(9);
  const [reference,...varied]=passes('cross');
  expect(reference).toEqual({terrain:'3d',quality:'real3d',lens:'real3d'});
  expect(new Set(varied.map(x=>JSON.stringify(x))).size).toBe(6);
  for(const pick of varied){
    expect(Object.keys(pick).filter(k=>pick[k]!==reference[k])).toHaveLength(1);
    expect(all).toContainEqual(pick);
  }
});

it('keeps terrain and board fixed for the optional off control, distinct from BAS',()=>{
  const selected={terrain:'max',quality:'base3d',lens:'base3d'};
  const off={...selected,lens:'off'};
  expect(passes('pair',selected)).toEqual([off,selected]);
  expect(passes('single',selected)).toEqual([selected]);
  expect(passes('single',off)).toEqual([off]);
  expect(()=>passes('pair',off)).toThrow();
  expect(()=>passes('single',{...selected,terrain:'auto'})).toThrow();
});

it('rejects a wrong close-up, unplanned pauses and fallback and separates 30 from 60',()=>{
  const run={dual:true,lens:'base3d',actors:8,duration:6000};
  const scene={actors:8,goal:30,fps:30,interval:{count:180,p95:33.5},over50:0};
  const report={scene:[scene],camera2:{frames:130,profiles:[{mode:'base3d'}]},events:{},releases:{}};
  expect(assess(report,run)).toBe('Inom BAS-målet');
  expect(assess(report,{...run,lens:'real3d'})).toContain('Kamera 2');
  expect(assess({...report,gaps:{pauses:1}},run)).toContain('Ofullständig');
  expect(assess({...report,events:{fallback:1}},run)).toContain('Ofullständig');
  expect(assess({...report,scene:[{...scene,goal:60}]},run)).toBe('Utanför testgränserna');
});

it('runs four 2D board combinations without sending a room to either camera',()=>{
  const trial=encounter(),list=passes('flat');
  expect(list.map(p=>[p.quality,p.lens])).toEqual([
    ['real3d','real3d'],['real3d','max3d'],['max3d','real3d'],['max3d','max3d']]);
  for(const p of list){
    expect(p.terrain).toBe('2d');
    expect(trialRoom(trial,p.terrain)).toBeUndefined();
    expect(passes('single',p)).toEqual([p]);
  }
  expect(trialRoom(trial,'base')).toBe(trial.room);
  expect(trial.actors).toHaveLength(8);
});

import {models,soloList,idle} from '../dev-tests/bystrid-rotation/solo.js';
it('tests one idle actor in six settings without terrain or a second actor',()=>{
  expect(soloList('all')).toHaveLength(36);
  for(const key of Object.keys(models)){
    const list=soloList(key);
    expect(list.every(p=>p.model===key&&p.terrain==='none')).toBe(true);
    for(const mode of ['real3d','max3d']){
      expect(list.filter(p=>p.quality===mode).map(p=>p.lens)).toEqual(['off','real3d','max3d']);
    }
    expect(idle(key,2200)).toMatchObject({model:key,id:key,active:true,t:0});
  }
});
