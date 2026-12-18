import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {encounterKit,observer} from '../features/map/prometheus/events.js';
import {idlePair} from '../features/map/prometheus/standby.js';
import {rig,guardFrame} from '../features/map/prometheus/renderer.js';
import {IMPACT,END} from '../features/map/prometheus/coin.js';

const dirs=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
function board(kind,[q,r]=dirs[0]){
  const base={round_number:4,combat_id:'f',status:'resolved',player_visible:true};
  const hero={id:'a',source_type:'character',side:'heroes',visible_to_players:true,q:0,r:0,
    name_snapshot:'Astrid Eldhjärta',status:kind==='down'?'dead':'active',current_kp:kind==='down'?0:kind==='hit'?5:9};
  const guard={id:'g2',q,r,side:'enemies',source_type:'monster',status:'active',
    name_snapshot:'Skelettvakt #2',visible_to_players:true,current_kp:7};
  const other={...guard,id:'g1',q:-q,r:-r,name_snapshot:'Skelettvakt 1'};
  const r1={resolution_id:'strike',weapon_name:'Kortsvärd',weapon_key:'npc-weapon-0',attack_mode:'melee',
    success:kind!=='miss',outcome:kind==='miss'?'fail':'success',awaiting_parry:kind==='pending',hit_resolved:kind!=='pending'};
  const actions=[{...base,id:'attack',action_type:'attack',combatant_id:'g2',target_combatant_id:'a',result:r1}];
  if(['weapon','shield','hit'].includes(kind)){
    const item_kind=kind==='weapon'?'weapon':'shield';
    r1.parry={item_kind,item_key:item_kind==='shield'?'shield:wood':'weapon:doom',success:kind!=='hit'};
    r1.parry_decision=kind==='hit'?'failed':'parried';
    r1.parry_action_id='p';
    actions.push({...base,id:'p',action_type:'parry',combatant_id:'a',target_combatant_id:'g2',
      result:{...r1.parry,reaction_to_action_id:'attack'}});
  }
  if(['armor','hit','down'].includes(kind)){
    r1.parry_decision??=kind==='armor'?'unavailable':'declined';
    r1.damage={kp_before:9,kp_after:hero.current_kp,net_damage:kind==='armor'?0:kind==='down'?13:4,defeated:kind==='down'};
  }
  return {viewer:'player',motion:true,enabled:true,actors:[hero,other,guard],actions,
    fight:{active_actor_id:'g2',round_number:4,campaign_id:'game',id:'f'}};
}

test('the confirmed guard owns the attack in every bearing, including when a second guard is adjacent',()=>{
  const angles=new Set();
  for(const dir of dirs)for(const kind of ['shield','weapon','armor','hit','miss','down']){
    const s=board(kind,dir),read=observer(),copy=structuredClone(s);
    assert.equal(idlePair(s),undefined);
    assert.equal(read({...s,actions:[]}),null);
    const cue=read(s);
    assert.deepEqual([cue.a.id,cue.b.id,cue.victim,cue.incoming],['a','g2','a',true]);
    assert.equal(cue.kind,['shield','weapon'].includes(kind)?'parry':kind==='armor'?'hit':kind);
    assert.equal(cue.defense,['shield','weapon','armor'].includes(kind)?kind:null);
    angles.add(cue.angle);
    assert.equal(read(structuredClone(s)),null);
    assert.deepEqual(s,copy);
  }
  assert.equal(angles.size,6);
});

test('await a matching reaction, never replay after a reload or a change of actor, viewer or turn',()=>{
  const read=observer();
  assert.equal(read(board('pending')),null);
  assert.equal(read(board('pending')),null);
  assert.equal(read(board('weapon')).defense,'weapon');
  assert.equal(observer()(board('shield')),null);
  for(const change of [
    s=>s.viewer='gm',s=>s.fight.active_actor_id='g1',s=>s.fight.round_number++,
    s=>s.actors[0].visible_to_players=false,s=>s.actors[2].status='dead',
    s=>s.actors[2].q=2,s=>s.actors[2].state={in_reserve:true},
    s=>s.actions[0].player_visible=false,s=>s.actions[0].result.weapon_name='Långsvärd',
    s=>s.actions[0].result.attack_mode='ranged',s=>s.actions[0].result.weapon_key='swap',
    s=>s.actions[1].target_combatant_id='g1',s=>s.actions[1].player_visible=false,
    s=>s.actions[1].result.item_key='weapon:other',s=>s.actions[1].result.item_kind='weapon',
    s=>s.actions[1].result.reaction_to_action_id='other',s=>s.actions.pop()
  ]){
    const scan=observer(),s=board('shield');
    scan(board('pending'));change(s);
    assert.equal(scan(s),null);
  }
  const dead=board('down'),scan=observer();
  scan(board('pending'));dead.actors[0].current_kp=1;
  assert.equal(scan(dead),null);
});

test('actual hands and the equipped short sword decide the kit for both directions',()=>{
  const profile=(name,equipId,left)=>({weapons:[{name,equipId}],
    currentEquipment:{[left?'leftHand':'rightHand']:{kind:'weapon',itemId:equipId,hands:1},
      [left?'rightHand':'leftHand']:{kind:'shield',itemId:'wood'}}});
  const hand=(p,k)=>p.currentEquipment.leftHand?.itemId===k?'left':'right';
  const key=w=>w.equipId;
  for(const left of [true,false])for(const other of [true,false]){
    const a=profile('Dödsbringaren','doom',left),b=profile('Kortsvärd','npc-weapon-0',other);
    const prefix=(left?'left':'right')+(left===other?'-same':'');
    const kit=(parry,k='npc-weapon-0')=>encounterKit(a,b,k,parry,hand,key,true);
    assert.equal(kit({item_kind:'weapon',item_key:'weapon:doom'}),prefix+'-dual');
    assert.equal(kit({item_kind:'shield',item_key:'shield:wood'}),prefix+'-dual');
    assert.equal(kit({item_kind:'shield',item_key:'shield:gone'}),null);
    assert.equal(kit({item_kind:'weapon',item_name:'Yxa'}),null);
    assert.equal(kit(null,'other'),null);
    assert.equal(encounterKit(a,b,'doom',{item_kind:'weapon',item_name:'Kortsvärd'},hand,key),prefix+'-dual');
    delete b.currentEquipment[other?'rightHand':'leftHand'];
    assert.equal(kit(),prefix+'-weapon');
    a.weapons[0].name='Bredsvärd';
    assert.equal(kit(),null);
    a.weapons[0].name='Dödsbringaren';
    delete b.currentEquipment[other?'leftHand':'rightHand'];
    assert.equal(kit(),null);
  }
});

test('distinct incoming motion and Astrid alone under the seal, deterministic across seeks',()=>{
  const data=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const draw=rig(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),256);
  const pose=(kind,defense,t=1.34,incoming=true)=>draw(kind,t,-Math.PI/2,'left-dual',256,
    'both',true,null,incoming,defense).slice();
  const shield=pose('parry','shield');
  assert.notDeepEqual(shield,pose('parry','weapon'));
  assert.notDeepEqual(shield,pose('parry','shield',1.34,false));
  assert.notDeepEqual(pose('hit','armor',1.64),pose('hit',null,1.64));
  assert.notDeepEqual(pose('miss',null),pose('hit',null));
  assert.deepEqual(shield,pose('parry','shield'));
  for(let i=0;i<6;i++){
    const angle=i*Math.PI/3-Math.PI/2,kit=i%2?'right-same-weapon':'left-dual';
    const crop=t=>new Uint32Array(guardFrame(draw,t,angle,kit,256,true));
    const still=crop(END);
    assert.deepEqual(still,crop(END+1));
    assert.notDeepEqual(still,crop(IMPACT+.11));
    assert.ok(still.filter(p=>(p>>>24)===255).length>600);
    assert.notDeepEqual(still,new Uint32Array(guardFrame(draw,END,angle,kit,256,false)));
  }
});
