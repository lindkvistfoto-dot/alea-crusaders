import {encounterKit} from '../features/map/prometheus/events.js';
import {hitContact} from '../features/map/prometheus/hit-zones.js';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {it,expect} from 'vitest';

const read=file=>readFileSync(file,'utf8');
const roles=read('features/character/arm-roles.js');
const app=read('legacy/app.js'),combat=read('features/combat/runtime.js');
function section(source,first,next){
 const a=source.indexOf('function '+first+'('),b=source.indexOf('function '+next+'(',a);
 if(a<0||b<=a)throw Error(first);
 return source.slice(a,b);
}
function setup(){
 const current={derived:{},currentEquipment:{leftHand:{kind:'weapon',itemId:'s',primaryHand:'leftHand',hands:1},
  rightHand:{kind:'shield',itemId:'b',hands:1},head:{kind:'armor',itemId:'h'}},
  weapons:[{equipId:'s',name:'Dödsbringaren'},{equipId:'d',name:'Dolk'}],shields:[{equipId:'b',name:'Träsköld'}]};
 const ctx={current,activeCombat:null,editing:true,combatWeaponSwitchSession:null,canEditCharacter:()=>true,
  ensureEquipmentState(){},renderCurrentEquipment(){},save(){},alert(){},window:{aleaEquipmentCatalog:{canCarry:()=>true}},
  weaponGripForCharacter:()=>({linked:false}),CURRENT_EQUIP_LABELS:{},combatAttackProfile:()=>current,
  combatAttackWeaponOptions:()=>current.weapons,combatShieldDestroyed:()=>false,combatWornArmor:()=>[],escAttr:String};
 runInNewContext([roles,section(app,'equipRefEquals','clearEquippedItemRefs'),section(app,'swordHandField','setMax'),section(app,'combatEquipmentIsLocked','renderCurrentEquipment'),
  section(app,'clearTwoHandIfNeeded','confirmCombatWeaponSwitch').replace(/async\s*$/,''),
  section(combat,'combatPrimaryHandWeapon','combatAmbidextrousDuelWeapons'),
  section(combat,'combatTurnEquipmentHtml','combatWornArmor')].join('\n'),ctx);
 return ctx;
}
it('infers old slots without changing a sheet on display and pins the side before clearing',()=>{
 const x=setup(),c=x.current,before=JSON.stringify(c);
 expect(x.equipmentSlotLabel('leftHand')).toBe('Svärdsarm');
 expect(x.swordHandField()).toContain('Auto · Vänster');
 expect(JSON.stringify(c)).toBe(before);
 x.clearCurrentEquipmentSlot('leftHand');
 x.clearCurrentEquipmentSlot('rightHand');
 expect(c.derived.Svärdshand).toBe('Vänster');
 expect(x.equipmentSwordSlot()).toBe('leftHand');
});
it('respects explicit values, older metadata, lone shields and empty hands',()=>{
 const {resolve}=setup().aleaArmRoles;
 for(const v of ['V','Vänster','vänsterhänt','leftHand'])expect(resolve({derived:{Svärdshand:v}})).toBe('leftHand');
 expect(resolve({derived:{Svärdshand:'Höger'},mainHand:'left'})).toBe('rightHand');
 expect(resolve({dominant_hand:'left'})).toBe('leftHand');
 expect(resolve({currentEquipment:{rightHand:{kind:'shield'}}})).toBe('leftHand');
 expect(resolve({})).toBe('rightHand');
});
it('keeps equipped roles, item ids, grip and armor on a reversible switch',()=>{
 const x=setup(),eq=x.current.currentEquipment,initial=JSON.stringify(eq);
 x.changeSwordHand('rightHand');
 expect(eq.rightHand).toMatchObject({itemId:'s',primaryHand:'rightHand'});
 expect(eq.leftHand.itemId).toBe('b');
 expect(eq.head.itemId).toBe('h');
 x.changeSwordHand('rightHand');
 x.changeSwordHand('leftHand');
 expect(JSON.stringify(eq)).toBe(initial);
});
it('honours both hands for a two-handed grip, even if selected via the shield slot',()=>{
 const x=setup(),eq=x.current.currentEquipment;
 x.chooseCurrentEquipment('rightHand','weapon','s',2);
 expect(eq.leftHand).toEqual(eq.rightHand);
 expect(eq.rightHand.primaryHand).toBe('leftHand');
 expect(x.combatTurnEquipmentHtml({source_type:'character'})).toContain('Båda händerna');
 x.changeSwordHand('rightHand');
 expect(eq.leftHand.primaryHand).toBe('rightHand');
 x.clearCurrentEquipmentSlot('leftHand');
 expect([eq.leftHand,eq.rightHand]).toEqual([null,null]);
});
it('allows a torch or dagger in the shield slot and favours the sword arm in combat',()=>{
 const x=setup(),actor={source_type:'character'};
 x.chooseCurrentEquipment('rightHand','equipment','torch');
 expect(x.current.currentEquipment.rightHand.kind).toBe('equipment');
 x.chooseCurrentEquipment('rightHand','weapon','d');
 for(const side of ['leftHand','rightHand']){
  x.changeSwordHand(side);
  expect(x.combatPrimaryHandWeapon(actor).equipId).toBe('s');
  expect(x.combatTurnEquipmentHtml(actor)).toMatch(/Svärdsarm.*Dödsbringaren.*Sköldarm.*Dolk/);
 }
});
it('keeps arm identity locked in battle and while previewing a weapon switch',()=>{
 const x=setup();
 for(const status of ['active','paused']){
  x.activeCombat={status};
  x.changeSwordHand('rightHand');
  expect(x.equipmentSwordSlot()).toBe('leftHand');
  expect(x.swordHandField()).not.toContain('select');
 }
 x.activeCombat.status='active';
 x.combatWeaponSwitchSession={original:structuredClone(x.current.currentEquipment)};
 x.current.currentEquipment={};
 expect(x.equipmentSwordSlot()).toBe('leftHand');
});

it('carries the same arm roles through combat snapshots, parries and anatomical hit zones',()=>{
 const x=setup(),c=x.current;
 c._dbId='A';
 Object.assign(x,{combatNumber:(v,d)=>v==null?d:Number(v),combatStateValue:()=>null,combatEffectiveAttribute:()=>null});
 runInNewContext([
  section(combat,'combatSourceStats','combatLoadSceneRuntimeData').replace(/async\s*$/,''),
  section(combat,'combatAttackProfile','combatWeaponCategory')
 ].join('\n'),x);
 const who={source_type:'character',source_id:'A'};
 const enemy={weapons:[{name:'Kortsvärd',equipId:'e'}],currentEquipment:{rightHand:{kind:'weapon',itemId:'e'}}};
 const visual=(o,id)=>o.currentEquipment.leftHand?.itemId===id?'left':'right';
 const palette=Float32Array.from({length:76*16},(_,i)=>Number(i%16%5===0));
 for(const side of ['leftHand','rightHand']){
  x.changeSwordHand(side);
  const state=x.combatSourceStats(who,{characters:new Map([['A',{data:c}]])});
  for(const chars of [[],[c]]){
   x.chars=chars;
   const profile=x.combatAttackProfile({...who,state});
   expect(profile.swordSlot).toBe(side);
   for(const item of ['weapon','shield']){
    const parry={item_kind:item,item_key:item==='shield'?'shield:b':'weapon:s'};
    const kit=encounterKit(profile,enemy,'e',parry,visual,w=>w.equipId,true);
    const mirror=side==='leftHand'?-1:1;
    expect(kit.startsWith(side.slice(0,-4)+'-')).toBe(true);
    const actor={node:{toGlobal:v=>({...v,x:v.x*mirror})},palette};
    const pose={kit,model:'astrid',t:1.3,beat:1.3,target:true,shown:true,kind:'parry',defense:item};
    const contact=hitContact(pose,actor);
    expect(contact.item).toBe(item);
    expect(Math.sign(contact.x)).toBe(mirror*(item==='shield'?1:-1));
    for(const hitZone of ['left_arm','right_arm']){
     const point=hitContact({...pose,kind:'hit',hitZone},actor);
     expect(point.zone).toBe(hitZone);
     expect(Math.sign(point.x)).toBe(hitZone==='left_arm'?1:-1);
    }
   }
  }
 }
});
