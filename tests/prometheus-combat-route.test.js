import {expect,it} from 'vitest';
import {combatRoute,routePose} from '../features/map/prometheus/combat-route.js';
import {stageFacing} from '../features/map/prometheus/stage-facing.js';

const travel=combatRoute(0,[[0,0],[86,0]],240);
const hero={id:'a',r:50,model:'astrid',travel,x:0,y:0};

it.each([['astrid',.66],['guard',.627],['lyra',.506],['evalin',.352]])(
  'centers a passing step on one fast hex and fades %s into guard at both ends',(model,stride)=>{
    const p={...hero,model};
    expect(routePose(p,-1)).toBeUndefined();
    expect(routePose(p,0).gait.weight).toBe(0);
    const {heading,gait}=routePose(p,120);
    expect(heading).toBeCloseTo(Math.PI/2);
    expect(gait.stride).toBeCloseTo(stride);
    expect(gait.phase).toBeCloseTo(.25);
    expect(gait.weight).toBe(1);
    expect(routePose(p,225).gait.weight).toBeLessThan(.1);
    expect(routePose(p,240)).toBeUndefined();
  });

it('softens a short step without changing the map clock',()=>{
  const fast={...hero,travel:combatRoute(0,[[0,0],[86,0]],120)};
  const mid=routePose(fast,60).gait;
  expect(mid.phase).toBeCloseTo(.25);
  expect(mid.weight).toBeGreaterThan(.5);
  expect(mid.weight).toBeLessThan(.6);
  expect(routePose(fast,120)).toBeUndefined();
});

it('preserves elapsed phase across shifted anchors, extensions and uneven leg times',()=>{
  const extended=combatRoute(0,[[-86,-50],[0,-50],[0,0]],1240,[0,240,1240]);
  const p={...hero,travel:extended};
  expect(routePose(p,120)).toEqual(routePose(hero,120));
  expect(routePose(p,240).heading).toBeCloseTo(Math.PI/4);
  expect(routePose(p,241).heading).toBeLessThan(routePose(p,239).heading);
  const halfway=routePose(p,740);
  expect(halfway.heading).toBe(0);
  // The slow leg covers half a rig unit of distance by this point.
  const steps=2*(halfway.gait.phase-routePose(p,240).gait.phase);
  expect(steps*halfway.gait.stride).toBeCloseTo(.5);
});

it('follows the eased first leg around a corner across ±π without speeding up the walk',()=>{
  const route=combatRoute(0,[[0,0],[10,-80],[0,-160]],480,[0,240,480],true);
  const p={...hero,travel:route,originX:0,originY:0,x:9,y:-72};
  const {heading,gait}=routePose(p,180);
  expect(heading).toBeGreaterThan(Math.atan2(10,-80));
  expect(Math.cos(heading)).toBeLessThan(-.99);
  expect(gait.phase-routePose(p,120).gait.phase).toBeCloseTo(1.3*.06);
});

it('limits a glance to discovered rivals and keeps gait out of the original pose data',()=>{
  const orient=stageFacing();
  const actors=['a','b','c'].map(id=>({id,q:0,r:0,visible_to_players:true,status:'active',side:id==='a'?'heroes':'foes'}));
  const s={actors,fight:{id:'f',active_actor_id:'a'},focus:'b',cameraVisible:p=>p.id!=='b'};
  const data=Object.freeze({angle:0});
  const frame=now=>orient([{...hero,model:'lyra',data},{id:'b',x:20,y:-20,r:50},{id:'c',x:80,y:80,r:50}],s,null,now)[0];
  const p=frame(120);
  expect(p.partnerId).toBe('c');
  expect(p.gait.look).toBeCloseTo(-.42);
  expect(p.data.gait).toBe(p.gait);
  expect(p.data.angle).toBeCloseTo(Math.PI/2);
  s.cameraVisible=()=>true;
  expect(frame(135).gait.look).toBeLessThan(0);
  expect(frame(202).gait.look).toBeGreaterThan(0);
  s.cameraVisible=()=>false;
  expect(frame(220).gait.look).toBe(0);
  expect(data).toEqual({angle:0});
});

it('leaves previews, airborne or casting figures, weapon reactions and other models alone',()=>{
  for(const other of [{travel:null,moving:true,preview:true},{visual:{dataset:{icarus:'air'}}},
    {active:true,model:'lyra'},{cue:{rowId:'attack'}},{target:true},{model:'fire'},{model:'grave'}]){
    expect(routePose({...hero,...other},100)).toBeUndefined();
  }
});
