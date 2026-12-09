import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
function section(start,end){
 const a=runtime.indexOf(start),b=runtime.indexOf(end,a);
 if(a<0||b<a)throw Error('Missing combat code '+start);
 return runtime.slice(a,b);
}
const source=[
 section('function combatNumber(','function combatStateValue('),
 section('function combatAttackProfile(','function combatWeaponCategory('),
 section('function combatParseDamageFormula(','function combatParryResultHtml('),
 section('function combatWornArmor(','function combatTurnVitalPercent(')
].join('\n');
const ref=itemId=>({kind:'armor',itemId});
const leather=ref('leather'),mail=ref('mail');
function setup(currentEquipment,ward=0){
 const logs=[],patches=[],rolls=[4,2];
 const actor={id:'guard',name_snapshot:'Skelettvakt',state:{}};
 const target={id:'hero',source_type:'character',name_snapshot:'Evalin',current_kp:11,status:'active',
  state:{attack_profile:{currentEquipment,armor:[
   {equipId:'leather',name:'Läder',abs:2},{equipId:'mail',name:'Ringbrynja',abs:5}
  ]}}};
 const api=runInNewContext(source+'\n({damage:combatResolveDamage,abs:combatArmorAbsorption,html:combatDamageResultHtml})',{
  activeCombat:{id:'battle',round_number:1},centralCampaignId:'campaign',
  combatRollDice:async()=>({rolls:[{value:rolls.shift()}]}),
  combatEffectiveAttribute:()=>null,combatProtectionValue:()=>({points:ward,names:[]}),combatHideMagicResultPopup(){},escAttr:String,
  async dbJson(path,options){
   const row=JSON.parse(options.body);
   if(path==='combat_log'){logs.push(row);return []}
   expect(path).toContain('&current_kp=eq.'+target.current_kp);
   patches.push(row);
   return [{...row,status:row.status||'active'}]
  }
 });
 const hit=(key,label,perfect=false)=>api.damage(actor,target,{damage:'1T6+1'},perfect,{key,label},perfect);
 return {api,target,hit,logs,patches};
}

describe('Armor follows the hit location and all damage shares one KP total',()=>{
 it.each([
  ['no armor worn',{},0,0,6,3],
  ['legs only',{legs:leather},0,0,6,3],
  ['torso only',{torso:leather},0,2,6,5],
  ['arms only',{arms:leather},2,0,8,5],
  ['same leather on both',{arms:leather,torso:leather},2,2,8,7],
  ['stronger armor elsewhere',{arms:leather,torso:leather,head:mail},2,2,8,7]
 ])('replays the two hits on Evalin with %s',async(_,eq,arm,chest,first,last)=>{
  const x=setup(eq);
  await x.hit('right_arm','Höger arm');
  await x.hit('chest','Bröstkorg');
  expect(x.logs.map(l=>l.details)).toMatchObject([
   {gross_damage:5,armor_absorption:arm,armor_uncovered:!arm,net_damage:5-arm,kp_before:11,kp_after:first,hit_location:{key:'right_arm'}},
   {gross_damage:3,armor_absorption:chest,armor_uncovered:!chest,net_damage:3-chest,kp_before:first,kp_after:last,hit_location:{key:'chest'}}
  ]);
  expect(x.patches.map(p=>p.current_kp)).toEqual([first,last]);
  expect(x.target.current_kp).toBe(last);
  expect(x.logs[0].message).toContain('Höger arm');
  expect(x.logs[1].message).toContain('Bröstkorg');
  expect(x.api.html(x.logs[0].details)).toContain(arm?'Läder':'Ingen här');
 });
 it('maps all seven locations, including both sides and the abdomen',()=>{
  const keys=['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg'];
  for(const [slot,covered] of Object.entries({head:['head'],torso:['chest','abdomen'],arms:['left_arm','right_arm'],legs:['left_leg','right_leg']})){
   const x=setup({[slot]:mail});
   for(const key of keys)expect(x.api.abs(x.target,{key})).toMatchObject(covered.includes(key)
    ?{absorption:5,names:['Ringbrynja'],uncovered:false}:{absorption:0,names:[],uncovered:true});
  }
 });
 it('ignores inventory without a matching worn reference',()=>{
  for(const eq of [null,{arms:ref('removed')},{arms:{kind:'equipment',itemId:'mail'}}]){
   const x=setup(eq);
   expect(x.api.abs(x.target,{key:'left_arm'}).absorption).toBe(0);
  }
 });
 it('keeps wards, perfect hits and zero damage independent of coverage',async()=>{
  const x=setup({torso:mail},1);
  expect(await x.hit('chest','Bröstkorg')).toMatchObject({net_damage:0,kp_after:11});
  expect(await x.hit('left_leg','Vänster ben')).toMatchObject({armor_uncovered:true,net_damage:2,kp_after:9});
  expect(await x.hit('abdomen','Mage',true)).toMatchObject({armor_original_absorption:5,armor_ignored:true,armor_absorption:0,net_damage:6,kp_after:3});
 });
 it('keeps general protection for locationless damage and NPC or monster profiles',()=>{
  const x=setup({arms:leather});
  expect(x.api.abs(x.target,null).absorption).toBe(2);
  for(const type of ['npc','monster']){
   x.target.source_type=type;
   expect(x.api.abs(x.target,{key:'head'})).toMatchObject({absorption:5,uncovered:false});
  }
 });
});
