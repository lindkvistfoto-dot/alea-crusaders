import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rig} from '../features/map/prometheus/renderer.js';
import {livingPose,presence,RETURN,SPEED} from '../features/map/prometheus/life.js';
import {idleBudget} from '../features/map/prometheus/idle-budget.js';
import {idlePair} from '../features/map/prometheus/standby.js';

test('only an unambiguous active pair is eligible, without mutating the board',()=>{
  const a={id:'a',q:0,r:0,side:'heroes',status:'active',visible_to_players:true,source_type:'character',name_snapshot:'Astrid Eldhjärta'};
  const b={...a,id:'b',side:'enemies',source_type:'monster',name_snapshot:'Skelettvakt 2',q:1};
  const s={actors:[b,a],fight:{active_actor_id:'a'},enabled:true,motion:true};
  const copy=structuredClone(s);
  for(const id of ['a','b'])assert.equal(idlePair({...s,fight:{active_actor_id:id}}).b,b);
  for(const patch of [{enabled:false},{motion:false},{actors:[a,b,{...b,id:'c',q:-1}]},{fight:{active_actor_id:'other'}}]){
    assert.equal(idlePair({...s,...patch}),undefined);
  }
  for(const patch of [{status:'dead'},{q:2},{visible_to_players:false},{state:{in_reserve:true}}]){
    assert.equal(idlePair({...s,actors:[a,{...b,...patch}]}),undefined);
  }
  assert.deepEqual(s,copy);
});

test('both feet stay planted, props remain attached and the guard does not breathe',()=>{
  const bind=new Float32Array(58*16);
  for(let i=0;i<58;i++){
    const d=i*16;
    bind[d]=bind[d+5]=bind[d+10]=bind[d+15]=1;
    bind[d+12]=i*.01;bind[d+13]=i*.02;bind[d+14]=i*.03;
  }
  const bone=(m,i)=>m.slice(i*16,i*16+16);
  bind.set(bone(bind,31),28*16);
  bind.set(bone(bind,57),45*16);
  const at=t=>{
    const m=bind.slice();
    livingPose(m,presence('miss',0,{time:t}),true);
    for(const i of [18,23,48,54])assert.deepEqual(bone(m,i),bone(bind,i));
    for(const [a,b] of [[28,31],[45,57]])assert.deepEqual(bone(m,a),bone(m,b));
    return m;
  };
  const still=at(0);
  assert.notDeepEqual(bone(at(.62),2),bone(still,2));
  assert.deepEqual(at(.62).slice(640),still.slice(640));
  assert.notDeepEqual(bone(at(1.34),42),bone(still,42));
  assert.notDeepEqual(bone(at(3.2),44),bone(still,44));
});

test('the idle sampler backs off locally and recovers without oscillating',()=>{
  const b=idleBudget();
  assert.equal(b.rate,10);
  b.sample(56,61);
  assert.deepEqual([b.width,b.rate],[256,8]);
  for(let i=0;i<60;i++)b.sample(7,12);
  assert.deepEqual([b.width,b.rate],[368,12]);
  for(let i=0;i<3;i++)b.sample(26,29);
  assert.equal(b.rate,10);
  assert.equal(b.frames,64);
});

test('contact is identical to 09. Recovery returns to the same breathing pose even on a seek',()=>{
  const b=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const draw=rig(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
  const frame=(k,t,i,life)=>draw(k,t,i*Math.PI/3,'left-dual',256,'both',true,life).slice();
  const life={time:1.28},end={time:3.14/SPEED+life.time,after:(3.14-RETURN)/SPEED};
  for(let i=0;i<6;i++){
    const first=frame('miss',0,i,life);
    assert.notDeepEqual(first,frame('miss',0,i,{time:3.22}));
    assert.deepEqual(frame('parry',0,i,life),first);
    assert.deepEqual(frame('parry',3.14,i,end),frame('miss',0,i,end));
  }
  for(const k of ['miss','hit','parry','down']){
    assert.deepEqual(frame(k,1.3,1,life),frame(k,1.3,1));
  }
  assert.equal(presence('down',4,life),null);
  assert.deepEqual(frame('down',4,2,life),frame('down',4,2));
  assert.notEqual(presence('miss',0,end).air,presence('miss',0,{time:end.time}).air);
  assert.equal(presence('miss',0,{time:10,after:8}).air,presence('miss',0,{time:10}).air);
});
