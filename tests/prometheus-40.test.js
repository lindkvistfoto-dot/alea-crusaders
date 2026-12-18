import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {magicObserver,modelOf,element,mageFrame} from '../features/map/prometheus/magic-events.js';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';
import {magicStage} from '../features/map/prometheus/magic-stage.js';

function setup(){
  const a={id:'a',source_type:'character',side:'heroes',visible_to_players:true,q:0,r:0,
    name_snapshot:'Lyra Gråväv',status:'active'};
  const row={combat_id:'f',combatant_id:'a',id:'cast',action_type:'spell',slot_key:'primary',status:'planned',
    player_visible:true,round_number:1,source_data:{action_key:'spell_cast',spell_name:'Eldsalamander'},result:{}};
  const s={actors:[a],actions:[row],fight:{campaign_id:'game',id:'f',active_actor_id:'a',round_number:2},
    enabled:true,motion:true,viewer:'P'};
  const cast=()=>Object.assign(row,{status:'resolved',result:{cast_round:2,success:true}});
  return {a,s,row,cast};
}

test('Lyra must be visible and in play, including on the GM board',()=>{
  const {a}=setup();
  assert.equal(modelOf(a),'lyra');
  for(const patch of [{visible_to_players:false},{source_type:'npc'},{state:{in_reserve:true}},
    {q:null},{name_snapshot:'Lyra'},{status:'dead'}])assert.equal(modelOf({...a,...patch}),undefined);
});
test('a spell prepared in an earlier round releases once, only on the confirmed turn',()=>{
  const {s,cast}=setup(),observe=magicObserver();
  assert.equal(observe(s),null);cast();
  assert.equal(observe(s).clip,'fire');assert.equal(observe(s),null);
  assert.equal(magicObserver()(s),null);
  s.viewer='SL';assert.equal(observe(s),null);
  for(const {apply} of [{apply:x=>x.row.player_visible=false},{apply:x=>x.a.visible_to_players=false},
    {apply:x=>x.s.fight.active_actor_id='b'},{apply:x=>x.row.result.cast_round=1},{apply:x=>x.s.motion=false}]){
    const x=setup(),watch=magicObserver();watch(x.s);x.cast();apply(x);assert.equal(watch(x.s),null);
  }
});
test('confirmed staff strike respects parry delay and target visibility',()=>{
  const {s,row,a}=setup(),observe=magicObserver();observe(s);
  s.actors.push({...a,id:'b',q:1,name_snapshot:'Vakt'});
  Object.assign(row,{target_combatant_id:'b',status:'resolved',action_type:'attack',round_number:2,
    result:{resolution_id:'strike',weapon_name:'Stav',attack_mode:'melee',awaiting_parry:true,hit_resolved:false}});
  assert.equal(observe(s),null);
  Object.assign(row.result,{awaiting_parry:false,hit_resolved:true});
  const clip=observe(s);assert.equal(clip.clip,'strike');assert.equal(clip.angle,Math.PI/2);
});
test('four elements and a failed release returning from the hold',()=>{
  assert.deepEqual(['Eldboll','Luftväg','Undin','Stenvägg'].map(element),['fire','air','water','earth']);
  const cue={clip:'water',start:0,prepared:true};
  assert.ok(mageFrame(310,0,null,{...cue,success:true}).t>3);
  assert.ok(mageFrame(310,0,null,cue).t<2.58);
  assert.equal(mageFrame(3100,0,null,cue).clip,'idle');
});
test('the 33.5 mesh has valid skinning and continuous joint playback in every clip',()=>{
  const z=gunzipSync(readFileSync('features/map/prometheus/lyra-40.bin'));
  const r=lyraModel(z.buffer.slice(z.byteOffset,z.byteOffset+z.byteLength));
  const {n,count,loops}=r.info;
  assert.equal(n,160);assert.equal(Object.keys(loops).length,6);
  assert.ok(r.faces.every(i=>i<count));assert.ok(r.attributes[3].every(i=>i<n));
  const w=r.attributes[4];
  for(let i=0;i<w.length;i+=4)assert.ok(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-255)<=2);
  for(const [name,[,,len]] of Object.entries(loops)){
    const start=r.sample(name,0).slice();
    for(let i=1;i<=16;i++)assert.ok(r.sample(name,len*i/16).every(Number.isFinite));
    assert.notDeepEqual(start,r.sample(name,len*.43));
    assert.deepEqual(start,r.sample(name,0));
  }
});
test('flat mode does no board reads or worker allocation',()=>{
  const stage=magicStage({mode:'flat',view:()=>assert.fail(),workerFactory:()=>assert.fail()});
  stage.sync(true);stage.sync();assert.equal(stage.stats().failed,false);stage.stop();
});
