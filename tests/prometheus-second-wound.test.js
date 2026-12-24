import {expect,it} from 'vitest';
import {observer} from '../features/map/prometheus/events.js';
import {stageFacing} from '../features/map/prometheus/stage-facing.js';
import {confirmedWound,woundShot} from '../features/map/prometheus/second-wound.js';

function fixture(incoming=false,key='right_arm'){
  const hero={id:'a',q:0,r:0,name_snapshot:'Astrid Eldhjärta',source_type:'character',side:'heroes',
    visible_to_players:true,status:'active',current_kp:14};
  const enemy={id:'b',q:1,r:0,name_snapshot:'Skelettvakt',source_type:'monster',side:'enemies',
    visible_to_players:true,status:'active',current_kp:5};
  const [actor,target]=incoming?[enemy,hero]:[hero,enemy];
  const s={fight:{id:'battle',campaign_id:'game',round_number:3,status:'active',active_actor_id:actor.id},
    viewer:'test',actors:[hero,enemy],actions:[]};
  const observe=observer();
  observe(s);
  const damage={net_damage:4,kp_before:target.current_kp+4,kp_after:target.current_kp,defeated:false,
    gross_damage:8,armor_absorption:3,effect_protection:1,armor_names:['private']};
  const result={resolution_id:'strike',attack_mode:'melee',hit_resolved:true,awaiting_parry:false,
    success:true,outcome:'success',parry_decision:'declined',hit_location:{key,roll:6},damage,
    weapon_name:incoming?'Kortsvärd':'Dödsbringaren',weapon_key:'w'};
  const row={id:'action',round_number:3,combat_id:'battle',action_type:'attack',player_visible:true,
    status:'resolved',combatant_id:actor.id,target_combatant_id:target.id,result};
  s.actions.push(row);
  const cue=observe(s);
  const a={id:actor.id,model:incoming?'guard':'astrid',shown:true,x:0,y:0};
  const b={id:target.id,model:incoming?'astrid':'guard',shown:true,x:0,y:50,
    target:true,kind:cue.kind,hitZone:key,beat:incoming?1.3:1.343,t:2};
  return {s,a,b,cue,actor,target,row,result,damage,read:()=>woundShot(s,[a,b],cue)};
}

it.each([true,false])('keeps the attack visible through contact and limits the insert to recovery (incoming=%s)',incoming=>{
  const {a,b,read}=fixture(incoming);
  for(const time of [0,b.beat,b.beat+.399,3.14,4,NaN]){b.t=time;expect(read()).toBeNull();}
  b.t=b.beat+.40;
  expect(read()).toEqual({id:'action',resolution:'strike',progress:0,key:'right_arm',label:'Höger arm',roll:6,
    damage:{gross_damage:8,armor_absorption:3,effect_protection:1,net_damage:4}});
  b.t=(b.t+3.14)/2;
  expect(read().progress).toBeCloseTo(.5);
  b.t=3.139;
  expect(read().progress).toBeCloseTo(1);
  expect(a.cameraZone).toBeUndefined();expect(b.cameraZone).toBeUndefined();
});

it('preserves the recorded anatomical side and never guesses a missing die roll',()=>{
  for(const key of ['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg']){
    const {b,read,result}=fixture(true,key);
    b.kit='left-same-dual';delete result.hit_location.roll;
    expect(read().key).toBe(key);
    expect(read().roll).toBeUndefined();
  }
  for(const key of ['wing','constructor','__proto__',null])expect(fixture(false,key).read()).toBeNull();
});

it('never cuts to an absorbed, parried, missed, unresolved, lethal, unsupported or unrelated hit',()=>{
  const {a,b,cue,row,result,damage,read}=fixture();
  for(const [object,key,value] of [
    [a,'shown',false],[b,'shown',false],[b,'model','grave'],[b,'target',false],[b,'defense','armor'],
    [b,'kind','down'],[b,'kind','parry'],[b,'kind','miss'],[b,'hitZone','left_arm'],
    [cue,'victim','other'],[cue,'kind','down'],[row,'status','planned'],[row,'action_type','spell'],
    [result,'success',false],[result,'hit_resolved',false],[result,'awaiting_parry',true],
    [result,'parry_decision','parried'],[result,'parry',{success:true}],[result,'attack_mode','ranged'],
    [damage,'spell_damage',true],[damage,'net_damage',0],[damage,'net_damage',-2],
    [damage,'net_damage',NaN],[damage,'defeated',true],[damage,'kp_after',0],[damage,'kp_before',50]
  ]){
    const old=object[key];object[key]=value;
    expect(read(),key).toBeNull();
    object[key]=old;
  }
});

it('revalidates both visible models and the same public action after the pose returns to idle',()=>{
  const {s,a,b,actor,target,row,result,read}=fixture(true);
  const {id,resolution,key}=read();
  const idle={id:b.id,model:b.model,shown:true};
  const review=()=>confirmedWound(s,a,idle,id,resolution,key);
  expect(woundShot(s,[a,idle],null)).toBeNull();
  expect(review()?.label).toBe('Höger arm');
  for(const [object,field,value] of [
    [s.fight,'id','other'],[s.fight,'status','paused'],[s.fight,'round_number',4],
    [s.fight,'active_actor_id',b.id],[actor,'visible_to_players',false],[target,'visible_to_players',false],
    [target,'state',{in_reserve:true}],[target,'current_kp',2],[target,'status','dead'],
    [row,'combatant_id','x'],[row,'target_combatant_id','y'],[row,'player_visible',false],
    [result,'resolution_id','other'],[result.hit_location,'key','right_leg'],[s,'actions',[]]
  ]){
    const old=object[field];object[field]=value;
    expect(review(),field).toBeNull();
    object[field]=old;
  }
});

it.each([['lyra','strike'],['evalin',1],['fire',3]])('accepts a confirmed %s melee reaction on the guard clock', (model,clip)=>{
  const {s,a,b}=fixture();
  a.model=model;a.cue={source:a.id,target:b.id,resolution:'strike',rowId:'action',clip,start:0,end:1560};
  const guard={model:'guard',id:b.id,shown:true,x:0,y:40};
  stageFacing()([a,guard],s,null,1150);
  expect(woundShot(s,[a,guard],null)?.key).toBe('right_arm');
  a.cue.clip=42;
  expect(woundShot(s,[a,guard],null)).toBeNull();
  a.cue.clip=clip;a.cue.resolution='another';
  expect(woundShot(s,[a,guard],null)).toBeNull();
});
