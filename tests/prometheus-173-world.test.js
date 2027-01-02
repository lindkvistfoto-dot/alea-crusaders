import {expect,it} from 'vitest';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {completeVillage} from '../features/map/prometheus/gaia-layout.js';
import {radius} from '../dev-tests/bystrid-rotation/trial.js';

const actor=(frame,id)=>frame.items.find(p=>p.id===id);
const positions=frame=>frame.items.map(({id,x,y,angle})=>[id,x,y,angle]);
const cell=(world,q,r)=>{
  const c=world.room.village.cells.find(p=>p.q===q&&p.r===r&&p.kind==='open');
  return {x:c.x,y:c.z};
};

it('uses the same released village and three hero positions across all levels',()=>{
  const w=createWorld();
  expect(completeVillage(w.room.village.cells)).toBe(true);
  expect(w.room.village.floor).toBe(true);
  expect(w.frame(0,'B')).toMatchObject({items:[],yaw:0,focus:undefined});
  const heroes=w.frame(1200,'C'),cast=w.frame(1200,'D');
  expect(positions(heroes)).toEqual(positions(cast).slice(0,3));
  expect(positions(w.frame(9999,'D'))).toEqual(positions(cast));
  expect(cast.items.map(p=>p.model)).toEqual(['lyra','astrid','evalin','fire','guard','guard','guard','guard']);
  for(const p of cast.items){
    const from=w.actors.find(a=>a.id===p.id);
    expect(p.r).toBe(1);
    expect(p.x*radius).toBeCloseTo(from.x);
    expect(p.y*radius).toBeCloseTo(from.y);
  }
  expect(w.frame(1000,'D').yaw).toBe(0);
});

it('replays the same gait after a seek on every moving level and keeps the rigs separated',()=>{
  const w=createWorld();
  const first=w.frame(3175,'E'),p=actor(first,'evalin');
  expect(p.data.gait).toBe(p.gait);
  expect(p.gait.weight).toBe(1);
  expect(p.gait.approach).toBeGreaterThan(Math.sqrt(3));
  expect(p.travel.visualClock.walk.stride).toBeCloseTo(Math.sqrt(3)/5);
  let min=Infinity;
  for(let i=0;i<1200;i++){
    const {items}=w.frame(i*1000/60,'E');
    for(let k=0;k<items.length;k++)for(let n=0;n<k;n++){
      min=Math.min(min,Math.hypot(items[k].x-items[n].x,items[k].y-items[n].y));
    }
  }
  expect(min).toBeGreaterThan(1.45);
  for(const stage of 'EFGHIJ'){
    const again=w.frame(3175,stage);
    expect(again).toEqual(first);
    expect(again.items[0]).not.toBe(first.items[0]);
    expect(positions(w.frame(3175+w.duration,stage))).toEqual(positions(first));
  }
  expect(actor(w.frame(7000,'E'),'astrid').gait.weight).toBe(1);
  expect(actor(w.frame(17600,'E'),'b').gait.weight).toBe(1);
});

it('presents the actual paired contact poses and Lyra and salamander clips',()=>{
  const w=createWorld();
  for(const [t,focus,opponent] of [[10000,'astrid','d'],[12000,'d','astrid']]){
    const f=w.frame(t,'E');
    expect(f).toMatchObject({focus,opponent});
    expect(actor(f,focus)).toMatchObject({kind:'parry',target:false,t:1.3,active:true});
    expect(actor(f,opponent)).toMatchObject({kind:'parry',target:true,t:1.3,defense:'shield'});
  }
  expect(actor(w.frame(15100,'E'),'lyra').data.preparation.kind).toBe('spirit');
  expect(actor(w.frame(15500,'E'),'lyra').data.charge).toBeGreaterThan(.9);
  expect(actor(w.frame(17400,'E'),'fire').data.clip).toBe(3);
  expect(w.frame(10000,'E',{focus:'d'})).toMatchObject({focus:'d',opponent:'astrid'});
});

it('holds other positions, including a partial leg, and allows a second manual move from the end',()=>{
  const w=createWorld(),start=1950;
  const before=w.frame(start,'F');
  const walk={start,id:'lyra',origin:before.items,cells:[actor(before,'lyra'),cell(w,2,3)]};
  const midway=w.frame(start+650,'F',{walk});
  expect(actor(midway,'lyra').data.gait.weight).toBe(1);
  const end=w.frame(start+w.walkDuration(walk)+1,'F',{walk});
  expect(actor(end,'lyra')).toMatchObject(cell(w,2,3));
  expect(positions(end).slice(1)).toEqual(positions(before).slice(1));
  expect(positions(w.frame(41250,'F',{walk}))).toEqual(positions(end));
  const next={id:'lyra',start:41250,cells:[actor(end,'lyra'),cell(w,2,4)],origin:end.items};
  expect(actor(w.frame(45250,'F',{walk:next}),'lyra')).toMatchObject(cell(w,2,4));
  expect(actor(w.frame(45250,'F',{walk:next}),'evalin').x).toBe(actor(before,'evalin').x);
  expect(actor(w.frame(41250,'F'),'evalin').x).not.toBe(actor(before,'evalin').x);
});

it('stops before an occupied waypoint without an explicit initial snapshot',()=>{
  const w=createWorld();
  const walk={id:'evalin',start:0,cells:[cell(w,5,4),cell(w,4,4),cell(w,3,4)]};
  const final=w.frame(12000,'E',{walk});
  expect(actor(final,'evalin')).toMatchObject(cell(w,4,4));
  expect(actor(final,'fire')).toMatchObject(cell(w,3,4));
});

it('starts on the visible sub-hex position and leaves earlier snapshots unchanged',()=>{
  const w=createWorld(),start=2300;
  const before=w.frame(start,'F'),p=actor(before,'evalin');
  const elapsed=p.travel.visualClock.elapsed;
  w.frame(3950,'F');
  expect(p.travel.visualClock.elapsed).toBe(elapsed);
  const walk={id:p.id,start,origin:before.items,cells:[p,cell(w,4,4)]};
  expect(positions(w.frame(start,'F',{walk}))).toEqual(positions(before));
  expect(actor(w.frame(start+w.walkDuration(walk),'F',{walk}),'evalin')).toMatchObject(cell(w,4,4));
  const glide={id:'fire',start:0,cells:[cell(w,3,4),cell(w,4,4)]};
  expect(actor(w.frame(500,'E',{walk:glide}),'fire').data.clip).toBe(2);
});
