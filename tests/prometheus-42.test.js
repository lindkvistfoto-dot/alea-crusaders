import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {evalinFrame,evalinKit,evalinObserver} from '../features/map/prometheus/evalin-events.js';
import {modelOf} from '../features/map/prometheus/magic-events.js';

const zip=readFileSync('features/map/prometheus/evalin-42.bin'),z=gunzipSync(zip);
const rig=evalinModel(z.buffer.slice(z.byteOffset,z.byteOffset+z.byteLength));
const weapon={name:'Kastspjut',equipId:'s'},hand={kind:'weapon',itemId:'s',hands:1};
const kit={key:'s',armed:true,mirror:false};
function scene(){
  const a={id:'a',name_snapshot:'Evalin Hugger',source_type:'character',side:'heroes',status:'active',
    visible_to_players:true,q:0,r:0,current_kp:9};
  const b={...a,id:'b',name_snapshot:'Vakt',source_type:'monster',side:'enemies',q:3};
  const s={actors:[a,b],fight:{id:'f',active_actor_id:'a',round_number:3},viewer:'P',
    actions:[],motion:true,enabled:true,evalinKit:()=>kit};
  const r={weapon_key:'s',weapon_name:'Kastspjut',resolution_id:'roll',attack_mode:'ranged',
    hit_resolved:true,awaiting_parry:false,success:true};
  const row={id:'a1',player_visible:true,combat_id:'f',action_type:'attack',round_number:3,
    combatant_id:'a',target_combatant_id:'b',status:'resolved',result:r};
  const watch=evalinObserver();watch(s);
  s.actions.push(row);
  return {a,b,s,r,row,watch};
}

test('Evalin is a visible active hero, including the long form of his name',()=>{
  const {a}=scene();
  assert.equal(modelOf(a),'evalin');assert.equal(modelOf({...a,name_snapshot:'Evalin Hugger från Caddo'}),'evalin');
  for(const delta of [{name_snapshot:'Evalin'},{source_type:'npc'},{side:'enemies'},{visible_to_players:false},
    {state:{in_reserve:true}},{status:'dead'},{current_kp:0},{r:null}])assert.equal(modelOf({...a,...delta}),undefined);
});
test('equipped hand, free hand, missing weapon and exhausted stock',()=>{
  const make=(eq,list=[weapon])=>evalinKit({weapons:[weapon],currentEquipment:eq},list,w=>w.equipId);
  assert.deepEqual(make({rightHand:hand}),kit);
  assert.deepEqual(make({leftHand:hand}),{...kit,mirror:true});
  assert.equal(make({leftHand:hand},[]).armed,false);
  assert.equal(make({leftHand:null,rightHand:null}).armed,false);
  for(const eq of [null,{rightHand:hand,leftHand:{kind:'shield'}},{leftHand:{...hand,itemId:'x'}},
    {rightHand:{...hand,hands:2}}])assert.equal(make(eq),undefined);
});
test('a confirmed last throw plays once and no board identifiers reach the rig',()=>{
  const {s,watch}=scene();s.evalinKit=()=>({...kit,armed:false});
  assert.equal(evalinObserver()(s),null);
  const event=watch(s);assert.equal(event.clip,42);assert.equal(event.angle,Math.PI/2);
  assert.equal(watch(s),null);
  const cue={...event,start:0,end:1560},frame=evalinFrame(760,0,cue,s.evalinKit());
  assert.deepEqual(Object.keys(frame).sort(),['angle','armed','clip','mirror','t','u']);
  assert.equal(rig.indexCount(frame),rig.info.num);
  assert.equal(rig.indexCount(evalinFrame(1350,0,cue,s.evalinKit())),rig.info.body);
  assert.equal(rig.indexCount(evalinFrame(1500,0,cue,kit)),rig.info.num);
  assert.equal(evalinFrame(1560,0,cue,kit).clip,0);
});
test('no uncertain, historical, hidden, mismatched or duplicate cast',()=>{
  for(const change of [x=>x.s.enabled=false,x=>x.s.motion=false,x=>x.s.viewer='SL',x=>x.b.visible_to_players=false,
    x=>x.a.status='dead',x=>x.s.fight.active_actor_id='b',x=>x.row.player_visible=false,x=>x.r.weapon_key='other',
    x=>x.r.weapon_name='Långbåge',x=>x.r.outcome='fumble',x=>x.r.attack_mode='other',x=>x.r.hit_resolved=false,
    x=>x.row.combat_id='g',x=>x.s.actions.push({...x.row,id:'a2'})]){
    const x=scene();change(x);assert.equal(x.watch(x.s),null);
  }
  const {watch,s,row}=scene();row.player_visible=false;watch(s);row.player_visible=true;assert.equal(watch(s),null);
});
test('rehearsal strokes wait for parry and use the final result',()=>{
  for(const [clip,delta] of [[1,{}],[14,{success:false}],[9,{hit_location:{label:'Vänster ben'}}],
    [5,{parry_decision:'parried',parry:{success:true}}]]){
    const {r,watch,s}=scene();
    Object.assign(r,{attack_mode:'melee',awaiting_parry:true},delta);assert.equal(watch(s),null);
    r.awaiting_parry=false;assert.equal(watch(s).clip,clip);
  }
});
test('only actual damage triggers the stronger recoil',()=>{
  for(const [after,net,expected] of [[9,2,'hit'],[9,0,'block'],[8,1,undefined]]){
    const {row,r,s,watch}=scene();row.combatant_id='b';row.target_combatant_id='a';s.fight.active_actor_id='b';
    r.damage={kp_after:after,net_damage:net};assert.equal(watch(s)?.clip,expected);
  }
});
test('the turn follows each segment on the map clock, then stops',()=>{
  const cue={clip:'walk',angles:[Math.PI/2,0],start:10,end:610};
  assert.equal(evalinFrame(160,0,cue,kit).angle,Math.PI/2);
  assert.equal(evalinFrame(460,0,cue,kit).angle,0);
  assert.equal(evalinFrame(610,0,cue,kit).walk,undefined);
});
test('68-joint skin, independent javelin and both arm lengths across the entire score',()=>{
  const {n,body,num,count,bones}=rig.info;
  assert.ok(zip.length<800000);assert.equal(n,68);assert.ok(body<num&&num===rig.faces.length);
  assert.ok(rig.faces.every(i=>i<count));assert.ok(rig.attributes[3].every(i=>i<n));
  const joint=(name)=>bones.findIndex(b=>b.name===name);
  assert.ok(rig.faces.slice(body).every(i=>rig.attributes[3][4*i]===joint('finery')));
  assert.ok(!rig.attributes[3].includes(joint('silver')));
  const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const origin=name=>bones[joint(name)].origin;
  for(const clip of [0,1,5,9,14,42,'hit','block']){
    for(let i=0;i<=30;i++){
      const m=rig.sample(clip,i/12,{u:typeof clip==='number'?i*.086-1.21:i/30,walk:clip?null:[i/13,.74]});
      assert.ok(m.every(Number.isFinite));
      const {shoulder,elbow,wrist}=rig.trace;
      assert.ok(Math.abs(dist(shoulder,elbow)-dist(origin('a1'),origin('f1')))<1e-6);
      assert.ok(Math.abs(dist(wrist,elbow)-dist(origin('w1'),origin('f1')))<1e-6);
    }
  }
  const pose=rig.sample(0,0),hand=12*joint('finery');
  assert.ok(-.201*pose[hand]+.084*pose[hand+1]+.284*pose[hand+2]+pose[hand+3]<0);
});
test('release follows a ballistic arc even if the worker skipped the release frame',()=>{
  const tip=u=>{rig.sample(42,1+u,{u});return rig.trace.tip;};
  const a=tip(0),b=tip(.075),c=tip(.15);
  assert.ok(b[1]>a[1]+.94&&c[1]>b[1]+.94);
  assert.ok(c[2]-b[2]<b[2]-a[2]);assert.deepEqual(tip(.075),b);
});
