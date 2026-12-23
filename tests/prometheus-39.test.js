import {test,afterEach,vi} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {runInNewContext} from 'node:vm';
import {arrivals,graveKit,kitsForActor,observer,grave,weak,cells} from '../features/map/prometheus/events.js';
import {geometry,triangle} from '../features/map/prometheus/grave-space.js';
import {graveModel,gravePose} from '../features/map/prometheus/grave-model.js';
import {idlePair} from '../features/map/prometheus/standby.js';
import {guardFrame,rig} from '../features/map/prometheus/renderer.js';
import {IMPACT} from '../features/map/prometheus/coin.js';

function board(){
  const hero={id:'a',source_type:'character',side:'heroes',visible_to_players:true,q:0,r:0,
    name_snapshot:'Astrid Eldhjärta',status:'active',current_kp:9,max_kp:12};
  const b={id:'g',source_type:'monster',side:'enemies',visible_to_players:true,q:1,r:0,
    name_snapshot:'Gravgast',status:'active',current_kp:16,max_kp:16,state:{}};
  const action={id:'attack',action_type:'attack',combatant_id:'g',target_combatant_id:'a',
    combat_id:'f',round_number:1,status:'resolved',player_visible:true,result:{
      weapon_key:'Obeväpnad',weapon_name:'Obeväpnad',resolution_id:'strike',attack_mode:'melee',
      success:true,outcome:'success',awaiting_parry:false,hit_resolved:true,parry_decision:'declined',
      damage:{net_damage:3,kp_before:12,kp_after:9,defeated:false}}};
  return {viewer:'player',enabled:true,motion:true,fight:{id:'f',campaign_id:'game',round_number:1,
    active_actor_id:b.id},actions:[action],actors:[hero,b]};
}
function footprint(name){
  return runInNewContext(readFileSync('features/combat/footprint.js','utf8')+
    '\n;({combatFootprintCells,combatFootprintDistance})',{ALEA_SUPABASE_CONFIG:{name}});
}
function dev(){
  const fp=footprint('development');
  vi.stubGlobal('combatFootprintCells',fp.combatFootprintCells);
  return fp;
}
afterEach(()=>vi.unstubAllGlobals());

test('three cells by default only in DEV, saved shapes and other creatures are preserved',()=>{
  const fp=dev(),b=board().actors[1];
  assert.ok(grave(b));
  assert.equal(footprint('production').combatFootprintCells(b).length,1);
  assert.equal(fp.combatFootprintCells({...b,name_snapshot:'Skelettvakt'}).length,1);
  for(const shape of ['single','line3','diamond4']){
    b.state.footprint={shape};
    assert.equal(triangle(b),null);
    assert.ok(!grave(b));
  }
});

test('one visible pair from all 54 triangle contacts, face its centroid and invalidate a rotation',()=>{
  const fp=dev();
  let total=0,flat=0;
  for(let facing=0;facing<6;facing++)for(let q=-3;q<=3;q++)for(let r=-3;r<=3;r++){
    const s=board(),[a,b]=s.actors;
    Object.assign(b,{q,r,state:{footprint:{shape:'triangle3',facing}}});
    const read=observer();read({...s,actions:[]});
    const cue=read(s);
    if(fp.combatFootprintDistance(a,b)!==1){assert.equal(cue,null);continue;}
    const g=geometry(a,b);
    assert.equal(cue.incoming,true);
    assert.equal(cue.cells,idlePair(s).cells);
    assert.ok(Math.abs(g.x+Math.sin(cue.angle)*g.distance)<1e-8);
    assert.ok(Math.abs(g.y+Math.cos(cue.angle)*g.distance)<1e-8);
    if(Math.abs(g.distance-2)<1e-8)flat++;
    else assert.ok(Math.abs(g.distance-Math.sqrt(7))<1e-8);
    b.state.footprint.facing++;
    assert.notEqual(cue.cells,cells(a,b));total++;
  }
  assert.deepEqual([total,flat],[54,18]);
});

test('emerge only on a fresh placement or reveal, never on refresh, player change or round change',()=>{
  dev();
  const s=board(),b=s.actors[1],read=arrivals();
  assert.equal(read(s),null);
  b.state.in_reserve=true;assert.equal(read(s),null);
  b.state.in_reserve=false;assert.equal(read(s).kind,'rise');
  s.fight.round_number++;assert.equal(read(s),null);
  s.viewer='other';assert.equal(read(s),null);
  b.visible_to_players=false;assert.equal(read(s),null);
  b.visible_to_players=true;assert.equal(read(s).kind,'rise');
  s.motion=false;b.visible_to_players=false;read(s);
  b.visible_to_players=true;assert.equal(read(s),null);
  s.motion=true;assert.equal(read(s),null);
  s.actors=[b];assert.equal(idlePair(s).a.id,b.id);
  b.status='dead';assert.equal(idlePair(s),undefined);
});

test('require visible confirmed natural melee or Dödsbringaren, never infer a wound from a roll',()=>{
  dev();
  for(const alter of [
    s=>s.actors[1].visible_to_players=false,s=>s.actors[1].source_type='npc',
    s=>s.actors[1].state.in_reserve=true,s=>s.actors[1].state.footprint={shape:'single'},
    s=>s.actions[0].result.weapon_name='Långsvärd',s=>s.actions[0].result.awaiting_parry=true,
    s=>s.actions[0].result.attack_mode='ranged',s=>s.actors[0].current_kp=12
  ]){
    const read=observer(),s=board();
    read({...s,actions:[]});alter(s);assert.equal(read(s),null);
  }
  const s=board(),read=observer(),b=s.actors[1],row=s.actions[0];
  s.fight.active_actor_id='a';row.combatant_id='a';row.target_combatant_id='g';
  Object.assign(row.result,{weapon_name:'Dödsbringaren',weapon_key:'d',
    damage:{net_damage:17,kp_before:16,kp_after:0,defeated:true}});
  b.current_kp=4;assert.equal(weak(b),true);
  b.status='dead';b.current_kp=0;
  read({...s,actions:[]});
  const cue=read(s);
  assert.deepEqual([cue.kind,cue.incoming,cue.victim],['down',false,'g']);
  assert.equal(read(s),null);
  const a={weapons:[{name:'Dödsbringaren',equipId:'d'}],currentEquipment:{
    rightHand:{kind:'weapon',itemId:'d'},leftHand:{kind:'shield',itemId:'s'}}};
  const kit=p=>graveKit(a,'Obeväpnad',p,()=>'right',w=>w.equipId,true);
  assert.equal(kit({item_kind:'shield',item_key:'shield:s'}),'right-grave');
  assert.equal(kit({item_kind:'weapon',item_key:'weapon:d'}),'right-grave');
  assert.equal(kit({item_kind:'shield',item_key:'shield:other'}),null);
});
const bytes=file=>{
  const b=gunzipSync(readFileSync('features/map/prometheus/'+file+'.bin'));
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
};

test('36.2 rests at 3.25 m in all qualities and retains its 144 joints and chains',()=>{
  const data=bytes('gravgast-39'),g=graveModel(data);
  assert.equal(g.rig.bones.length,144);
  assert.equal(g.rig.bones.filter(b=>b.name.startsWith('Iron.')).length,50);
  assert.equal(g.rig.clips.length,16);
  assert.equal(graveModel(data,256).models.length,1);
  assert.equal(graveModel(data,368).models.length,2);
  assert.throws(()=>graveModel(data.slice(0,-7)));
  const pose=g.rig.pose(0,0);
  for(const m of g.models){
    g.project(m,pose,1,0,1,0,560,6.6,new Float32Array(112**2),new Float32Array(112**2),112,0);
    let z=0;
    for(let i=2;i<m.points.length;i+=6)z=Math.max(z,m.points[i]);
    assert.ok(Math.abs(z-3.25)<.0001);
  }
  for(const [kind,incoming,defense,id] of [['parry',true,'shield',8],['parry',true,'weapon',10],
    ['hit',true,null,9],['miss',true,null,11],['down',false,null,15]]){
    const p=gravePose(g.rig,kind,1.30,incoming,defense);
    assert.equal(p.id,id);assert.ok(Math.abs(p.t-p.fight.beat)<1e-6);
  }
});

test('floor clips the emergence, fallen Astrid stays under her own seal and the guard can render again',()=>{
  const scene={model:graveModel(bytes('gravgast-39'),256),distance:0};
  const draw=rig(bytes('astrid-05'),256);
  const frame=(k,t,inc=false,g=scene)=>draw(k,t,-Math.PI/2,g?'left-grave':'left-dual',256,'both',true,null,inc,null,g).slice();
  const first=frame('miss',1.31,false,null);
  assert.equal(frame('rise',0).some(x=>x!==0),false);
  assert.ok(frame('rise',1.2).filter(x=>x>>>24===255).length>80);
  scene.distance=Math.sqrt(7);
  const pose=frame('hit',1.32,true);
  assert.notDeepEqual(pose,frame('miss',1.32,true));
  assert.deepEqual(pose,frame('hit',1.32,true));
  const hero=new Uint32Array(guardFrame(draw,IMPACT,-Math.PI/2,'left-grave',256,true,scene));
  assert.ok(hero.filter(x=>x>>>24===255).length>260);
  assert.deepEqual(first,frame('miss',1.31,false,null));
});

test('one visible hero profile per cast, fresh hands and parry checks on the next cast',()=>{
  const {combatFootprintCells}=dev();
  const [hero,ghost]=board().actors;
  const guard={...ghost,id:'b',name_snapshot:'Skelettvakt'};
  const sword={kind:'weapon',itemId:'s'},shield={kind:'shield',itemId:'h'};
  const key=w=>w?.id||'';
  const hand=p=>p.currentEquipment.leftHand.kind==='weapon'?'left':'right';
  let hands={leftHand:sword,rightHand:shield};
  const profile=vi.fn(actor=>({
    currentEquipment:actor===hero?hands:{leftHand:shield,rightHand:sword},
    weapons:[{id:'s',name:actor===hero?'Dödsbringaren':'Kortsvärd'}]
  }));
  const cast=actor=>kitsForActor(actor,profile,combatFootprintCells,hand,key);
  const resolve=cast(hero);
  assert.equal(resolve(),'left-grave');
  assert.equal(resolve(ghost),'left-grave');
  for(let i=0;i<4;i++)assert.equal(resolve({...guard,id:'b'+i}),'left-dual');
  assert.equal(profile.mock.calls.filter(([actor])=>actor===hero).length,1);
  hands={rightHand:sword,leftHand:shield};
  assert.equal(cast(hero)(guard),'right-same-dual');
  assert.equal(cast(hero)(guard,'s',null,{item_kind:'shield',item_key:'shield:other'},true),null);
  assert.equal(cast(ghost)(ghost),'solo-grave');
});
