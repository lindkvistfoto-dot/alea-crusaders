import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {observer,direction,outcome,rigLoadout} from '../features/map/prometheus/events.js';
import {rig,SIZE} from '../features/map/prometheus/renderer.js';
import {adaptiveQuality,widths} from '../features/map/prometheus/quality.js';

const dirs=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
function board(kind='miss',dir=0){
  const [q,r]=dirs[dir],dead=kind==='down';
  const base={combat_id:'fight',round_number:2,player_visible:true,status:'resolved'};
  const a={id:'a',source_type:'character',side:'heroes',status:'active',visible_to_players:true,
    name_snapshot:'Astrid Eldhjärta',q:0,r:0};
  const b={id:'b',source_type:'monster',side:'enemies',status:dead?'dead':'active',visible_to_players:true,
    name_snapshot:'Skelettvakt 2',q,r,current_kp:dead?0:kind==='hit'?3:7};
  const result={resolution_id:'roll',weapon_name:'Dödsbringaren',weapon_key:'one',attack_mode:'melee',
    success:kind!=='miss',outcome:kind==='miss'?'fail':'success',awaiting_parry:kind==='pending',hit_resolved:kind!=='pending'};
  const actions=[{...base,id:'attack',action_type:'attack',combatant_id:a.id,target_combatant_id:b.id,result}];
  if(['parry','down','hit'].includes(kind)){
    result.parry_decision=kind==='parry'?'parried':'failed';
    result.parry_action_id='p';
    result.parry={item_kind:'shield',success:kind==='parry'};
    actions.push({...base,action_type:'parry',combatant_id:b.id,target_combatant_id:a.id,id:'p',
      result:{...result.parry,reaction_to_action_id:'attack'}});
    if(kind!=='parry')result.damage={net_damage:dead?9:4,kp_before:7,kp_after:b.current_kp,defeated:dead};
  }
  return {viewer:'player',fight:{id:'fight',status:'active',campaign_id:'game',round_number:2,active_actor_id:'a'},
    actors:[a,b],actions};
}

test('six rotations, never reflected, four confirmed outcomes, no game writes',()=>{
  const angles=new Set();
  for(let i=0;i<6;i++)for(const kind of ['miss','hit','parry','down']){
    const read=observer(),s=board(kind,i),copy=structuredClone(s);
    assert.equal(read({...s,actions:[]}),null);
    const cue=read(s);
    assert.equal(cue.kind,kind);
    angles.add(cue.angle);
    assert.equal(read(structuredClone(s)),null);
    assert.deepEqual(s,copy);
  }
  assert.equal(angles.size,6);
  assert.equal(direction({q:0,r:0},{q:1,r:1}),null);
});
test('pending attack may resolve on the same row, never before the shield decision',()=>{
  for(const kind of ['hit','parry','down']){
    const read=observer();
    read({...board(),actions:[]});
    assert.equal(read(board('pending')),null);
    assert.equal(read(board('pending')),null);
    assert.equal(read(board(kind)).kind,kind);
  }
});
test('reopening, wrong viewer, old rounds, hidden, mismatched and unrelated rows stay quiet',()=>{
  assert.equal(observer()(board('down')),null);
  for(const edit of [
    s=>s.viewer='other',s=>s.fight.campaign_id='different',s=>s.fight.active_actor_id='other',
    s=>s.actors[0].visible_to_players=false,s=>s.actors[1].visible_to_players=false,
    s=>s.actors[1].state={in_reserve:true},s=>s.actors[1].q=4,s=>s.actors[0].name_snapshot='Lyra',
    s=>s.actors[1].name_snapshot='Gravgast',s=>s.actions[0].round_number--,
    s=>s.actions[0].player_visible=false,s=>s.actions[0].result.weapon_name='Annat',
    s=>s.actions[0].result.attack_mode='ranged',s=>s.actions[0].combat_id='other',
    s=>s.actions[0].result.resolution_id='late',s=>s.actions[0].target_combatant_id=s.actors[1].id='other',
    s=>s.actions[1].result.reaction_to_action_id='another',s=>s.actions.pop(),
    s=>s.actions[1].player_visible=false,s=>s.actions[0].status='planned'
  ]){
    const read=observer(),s=board('down');
    read(board('pending'));edit(s);
    assert.equal(read(s),null,String(edit));
  }
});
test('failed or unavailable defense, absorbed hit and contradictory messages',()=>{
  const s=board('hit'),a=s.actions[0],r=a.result,b=s.actors[1];
  r.damage.net_damage=0;r.damage.kp_after=b.current_kp=7;
  assert.equal(outcome(a,b),'hit');
  delete r.parry;delete r.parry_action_id;
  for(const decision of ['unavailable','declined']){
    r.parry_decision=decision;
    assert.equal(outcome(a,b),'hit');
  }
  for(const patch of [{parry_decision:undefined},{hit_resolved:false},{awaiting_parry:true},
    {parry_decision:'parried',parry:{item_kind:'shield',success:true}},
    {damage:{...r.damage,defeated:true}},{damage:{...r.damage,kp_after:0}},{damage:null},{success:false}]){
    assert.equal(outcome({...a,result:{...r,...patch}},b),null);
  }
  const m=board('miss');m.actions[0].result.outcome='fumble';
  assert.equal(outcome(m.actions[0],m.actors[1]),null);
  const p=board('parry');p.actions[0].result.parry.item_kind='weapon';
  assert.equal(outcome(p.actions[0],p.actors[1]),'parry');
  p.actions[0].result.parry.item_kind='unrecognised';
  assert.equal(outcome(p.actions[0],p.actors[1]),null);
});
test('shared 3D rig, fixed hand transform, six distinct contact silhouettes',()=>{
  const data=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const bytes=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
  const move=new Int16Array(bytes,bytes.byteLength-4*129*58*16);
  for(let i=0;i<4*129;i++){
    const p=(i*58+28)*8;
    assert.deepEqual(move.subarray(p,p+8),move.subarray(p+24,p+32));
  }
  const draw=rig(bytes),centres=new Set();
  for(const [q,r] of dirs){
    const angle=direction({q:0,r:0},{q,r});
    const frame=draw('parry',1.31,angle).slice();
    assert.equal(frame.length,SIZE**2);
    let sum=0,count=0;
    for(let i=0;i<frame.length;i++)if(frame[i]>>>24===255){sum+=i;count++;}
    assert.ok(count>1000);
    centres.add(sum);
    const left=draw('parry',1.31,angle,'left-weapon').slice();
    assert.notDeepEqual(left,frame);
    assert.notDeepEqual(left,draw('parry',1.31,angle,'left-shield'));
    assert.notDeepEqual(frame,draw('down',2.52,angle));
  }
  assert.equal(centres.size,6);
});

test('DEV left-hand equipment and both guard configurations bind before rotation',()=>{
  const hero={currentEquipment:{leftHand:{kind:'weapon',itemId:'one'},rightHand:{kind:'shield'}}};
  const guard={currentEquipment:{rightHand:{kind:'weapon',itemId:'npc-weapon-0'}},
    weapons:[{name:'Kortsvärd',equipId:'npc-weapon-0'}]};
  const pick=parry=>rigLoadout(hero,guard,'one',parry,()=> 'left');
  assert.equal(pick(),'left-weapon');
  assert.equal(pick({item_kind:'weapon',item_name:'Kortsvärd'}),'left-weapon');
  assert.equal(pick({item_kind:'shield'}),null);
  guard.currentEquipment.leftHand={kind:'shield'};
  assert.equal(pick({item_kind:'shield'}),'left-dual');
  assert.equal(pick({item_kind:'weapon',item_name:'Kortsvärd'}),'left-weapon');
  assert.equal(pick({item_kind:'weapon',item_name:'Annat'}),null);
  hero.currentEquipment.leftHand.itemId='other';
  assert.equal(pick(),null);
});

test('quality uses local samples, steps down under pressure, only upgrades at a cut',()=>{
  const q=adaptiveQuality();
  assert.equal(q.width,368);
  q.warm([NaN,0,1]);
  q.warm([7,100,8]);
  q.warm([30,31,32]);
  assert.equal(q.width,560);
  q.sample(35,36,17);
  q.sample(12,13,16);
  q.sample(36,38,16);
  q.sample(36,40,17);
  assert.equal(q.width,560);
  q.sample(36,38,17);
  assert.equal(q.width,368);
  q.sample(8,110,16);
  assert.equal(q.width,256);
  for(let i=0;i<23;i++)q.sample(7,8,17);
  q.begin();
  assert.equal(q.width,256);
  q.sample(7,9,16);
  assert.equal(q.width,256);
  q.begin();
  assert.equal(q.width,368);
  for(let i=0;i<24;i++)q.sample(8,10,17);
  assert.equal(q.width,368);
  q.begin();
  assert.equal(q.width,560);
  q.sample(10,11,101);
  assert.equal(q.width,368);
  assert.equal(q.snapshot().changes,5);
  const old=q.snapshot();
  q.sample(NaN,1000,1);
  assert.deepEqual(q.snapshot(),old);
});

test('three resolutions keep both actors on the same pair of hexes',()=>{
  const data=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const draw=rig(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  for(const kind of ['miss','hit','parry','down']){
    const centres=widths.map(width=>{
      const pixels=draw(kind,1.31,Math.PI/2,'left-dual',width);
      assert.equal(pixels.length,width**2);
      let count=0,x=0,y=0;
      for(let i=0;i<pixels.length;i++)if(pixels[i]>>>24===255){
        count++;x+=i%width;y+=Math.floor(i/width);
      }
      assert.ok(count>width*width*.015);
      return [x/count/width,y/count/width];
    });
    for(const [x,y] of centres)assert.ok(Math.hypot(x-centres[2][0],y-centres[2][1])<.025);
  }
});

test('113 · two viewers converge once after reaction and KP arrive on different reads',()=>{
 for(const kind of ['parry','hit','down']){
  const complete=board(kind),gm=observer(),player=observer();
  gm({...complete,viewer:'gm',actions:[]});
  player({...complete,actions:[]});
  const first=structuredClone(complete);
  first.actions.pop();
  assert.equal(player(first),null);
  if(kind==='hit'){
    const stale=structuredClone(complete);
    stale.actors[1].current_kp=7;
    assert.equal(player(stale),null);
  }
  assert.equal(player(complete)?.kind,gm({...complete,viewer:'gm'})?.kind);
  assert.equal(player(complete),null);
  assert.equal(gm({...complete,viewer:'gm'}),null);
 }
});
test('113 · a hidden reaction or a changed turn never permits a delayed replay',()=>{
 for(const reason of ['hidden','turn']){
  const read=observer(),s=board('parry');
  read({...s,actions:[]});
  read({...s,actions:s.actions.slice(0,1)});
  const invalid=structuredClone(s);
  if(reason==='hidden')invalid.actions[1].player_visible=false;
  else invalid.fight.active_actor_id='b';
  assert.equal(read(invalid),null);
  assert.equal(read(s),null);
 }
});
