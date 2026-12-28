import {expect,it} from 'vitest';
import {encounter,assess,mount,yawAt,size} from '../dev-tests/bystrid-rotation/trial.js';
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
