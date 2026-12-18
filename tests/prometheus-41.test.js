import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {elementModel} from '../features/map/prometheus/fire-41.js';
import {plumes} from '../features/map/prometheus/fire-plumes.js';
import {magicObserver,modelOf,flameFrame} from '../features/map/prometheus/magic-events.js';
import {fireGrade} from '../features/map/salamander.js';
import {arrivalMs,trackArrivals} from '../features/map/salamander-arrival.js';

const key='eldsalamander_frammanad';
const spirit=(id='s')=>({id,source_type:'npc',visible_to_players:true,q:0,r:0,status:'active',current_kp:9,
  state:{summon_template_key:key,summon_element:'eld',summoning_action_id:'cast',summon_last_round:3,effect_grade:1}});
const z=gunzipSync(readFileSync('features/map/prometheus/element-41.bin'));
const rig=elementModel(z.buffer.slice(z.byteOffset,z.byteOffset+z.byteLength));

test('fire is keyed by its actual template, never by a display name or a hidden row',()=>{
  const a=spirit();
  assert.equal(modelOf(a,3),'fire');assert.equal(modelOf(a,4),undefined);
  for(const delta of [{in_reserve:true},{summon_template_key:'undin_frammanad'},{summon_expired:true},{summon_dismissed:true}]){
    assert.equal(modelOf({...a,name_snapshot:'Eldsalamander',state:{...a.state,...delta}},1),undefined);
  }
  for(const delta of [{visible_to_players:false},{source_type:'monster'},{status:'removed'},{status:'dead'},{current_kp:0}]){
    assert.equal(modelOf({...a,...delta},1),undefined);
  }
  const sizes=[1,2,3,4].map(grade=>fireGrade(key,grade));
  assert.deepEqual(sizes.map(x=>x.radius),[2,3,4,5]);
  assert.ok(sizes.every((x,i)=>!i||x.scale>sizes[i-1].scale));
});
test('all four siblings become visible once, none on reload or expired placement',()=>{
  const rows=[1,2,3,4].map(i=>spirit('a'+i)),lights=rows.map(c=>({id:'summon:'+c.id}));
  const watch=trackArrivals();
  assert.equal(watch([],[],0,true).size,0);
  assert.equal(watch(rows,lights,5,true).size,4);
  assert.equal(watch(rows,lights,5+arrivalMs,true).size,0);
  assert.equal(trackArrivals()(rows,lights,5000,true).size,0);
});
test('fire attack, defence and damage use the already resolved visible event once',()=>{
  const actor={...spirit('m'),source_type:'monster',state:{},q:1};
  for(const [clip,damage] of [[3,null],[4,0],[5,4]]){
    const a=spirit(),b=actor,source=clip===3?a:b,target=source===b?a:b;
    const s={fight:{id:'f',round_number:1,active_actor_id:source.id},actors:[a,b],motion:true,enabled:true,actions:[]};
    const observe=magicObserver();observe(s);
    s.actions.push({id:'attack',combat_id:'f',round_number:1,combatant_id:source.id,target_combatant_id:target.id,
      action_type:'attack',status:'resolved',player_visible:true,result:{resolution_id:'strike',attack_mode:'melee',
      success:true,awaiting_parry:false,hit_resolved:true,damage:{net_damage:damage,kp_after:9}}});
    const result=observe(s);
    assert.equal(result.clip,clip);assert.equal(result.actor,a);assert.equal(observe(s),null);
  }
});
test('the 34.3 mesh retains the common skeleton, face and every clip, with finite deformations',()=>{
  assert.equal(rig.bones.length,112);assert.equal(rig.clips.length,8);assert.equal(rig.mkeys.length,10);
  assert.ok(rig.indices.every(i=>i<rig.vertex.length/9));
  for(const {id,len} of rig.clips){
    const p=rig.pose(id,len*.47);
    assert.ok(rig.skinAt(p).every(Number.isFinite));
    assert.ok(p.world.every(v=>v.every(Number.isFinite)));
  }
  assert.ok(rig.pose(6,0).scale<.01);assert.ok(rig.pose(6,3).scale>.99);
  assert.ok(rig.pose(7,3).scale<.01);
});
test('heat and embers follow the compact column grid, reduced settings emit fewer triangles',()=>{
  const fx=plumes(rig);
  for(const clip of [0,2,3,4,5,6,7]){
    const p=rig.pose(clip,1.42),v=rig.skinAt(p);
    const count=power=>fx.populate(p,v,1.42,[1.42,1,1,1,0,0,0,0,1,power,0,1],36,80);
    const high=count(1);assert.ok(high>0&&high*12<=fx.vertices.length);
    assert.ok(fx.vertices.subarray(0,12*high).every(Number.isFinite));
    assert.ok(count(.45)<high);
  }
});
test('the map owns emergence and expiry duration, with idle resuming after each interval',()=>{
  for(const clip of [6,7]){
    const cue={clip,start:400,end:400+arrivalMs};
    assert.equal(flameFrame(400+arrivalMs/2,1,cue).t,1.5);
    assert.equal(flameFrame(400+arrivalMs,1,cue).clip,0);
  }
  assert.notEqual(flameFrame(200,0).t,flameFrame(200,1).t);
});
