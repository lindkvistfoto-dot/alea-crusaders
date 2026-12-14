import {resolve} from '../features/combat/spell-mishaps.js';
import {describe,test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const footprint=readFileSync(new URL('../features/combat/footprint.js',import.meta.url),'utf8');
const start=source.indexOf('function combatAntimagicOptions('),end=source.indexOf('async function chooseCombatParry(',start);
if(start<0||end<start)throw Error('Antimagic helpers missing');
const helperStart=source.indexOf('function combatItemMagicMultiplier(');
const helperEnd=source.indexOf('async function combatRecordItemMagicUse(',helperStart);
const code=source.slice(source.indexOf('function combatSpellRangeHexes('),source.indexOf('function combatFireballTargets('))+
 source.slice(source.indexOf('function combatMagicPsyCost('),source.indexOf('function combatSpellActualPsyCost('))+
 source.slice(helperStart,helperEnd)+'\n'+source.slice(start,end);
function harness(known=true,spent=false){
 const caster={id:'caster',name_snapshot:'Eldra',side:'enemies',status:'active',q:0,r:0},
  target={id:'target',name_snapshot:'Nox',side:'heroes',status:'active',q:1,r:0,current_psy:20};
 const spell={name:'ANTIMAGI',fv:15,school_fv:15,rule_id:'anti',range_text:'Sx10 rutor'};
 const action={id:'spell',combatant_id:'caster',round_number:2,status:'pending',
  source_data:{spell_name:'ELD (F)',effect_grade:2,damage_text:'1T6 per EG'},
  target_combatant_id:'target',
  result:{success:true,roll:4,effect_grade:2,full_damage:false,awaiting_antimagic:true,antimagic_kind:'damage',antimagic_target_ids:['target']}};
 const writes=[],damage=[];
 const env={activeCombat:{id:'fight',round_number:2},centralCampaignId:'camp',
  combatants:[caster,target],combatActions:[action],combatActiveEffects:[],combatEffectRegistry:[],
  combatSpellOptions:()=>known?[spell]:[],combatCannotReact:()=>false,combatHasUnusedAction:()=>!spent,
  combatChosenAction:()=>null,combatAxialDistance:()=>1,combatHasLineOfSight:()=>true,
  combatMagicCastPreflight:()=>({valid:true}),combatExpertRoll:async()=>({success:true,outcome:'success',roll:7}),
  combatSpendMagicPsy:async()=>{},combatAwardSpellErf:async()=>null,
  combatRollDice:async()=>({rolls:[{value:12}]}),combatOutcomeLabel:s=>s,combatShowOutcomeOverlay:()=>{},
  combatMagicTargetAllocations:()=>[],combatMagicDamageFormula:()=> '2T6',
  combatPlaySpellAnimation:()=>{},combatItemMagicAutomatedCount:()=>1,
  combatResolveDamage:async(a,victim)=>{damage.push(victim.id);return {total:7}},
  combatLoadEffects:async()=>{},loadActiveCombat:async()=>{},
  combatCanManage:()=>true,activeUser:()=>({id:'gm'}),escAttr:s=>String(s),
  document:{getElementById:()=>({value:'2'})},crypto:{randomUUID:()=> 'new-reaction'},alert:()=>{},
  dbJson:async(path,options={})=>{writes.push({path,body:options.body?JSON.parse(options.body):null});return path.includes('status=eq.pending')?[{id:'spell'}]:[]}
 };
 runInNewContext(footprint+'\n'+code+'this.api={combatAntimagicOptions,combatPendingAntimagic,combatAntimagicEgResistance,combatAntimagicPromptHtml,combatChooseAntimagic,combatDeclineAntimagic};',env);
 return {env,caster,target,action,writes,damage,api:env.api}
}
describe('Antimagi som reaktion',()=>{
 test('erbjuds bara om den är känd och handling kvarstår',()=>{
  expect(harness().api.combatPendingAntimagic().options).toHaveLength(1);
  expect(harness(false).api.combatPendingAntimagic().options).toHaveLength(0);
  expect(harness(true,true).api.combatPendingAntimagic().options).toHaveLength(0);
 });
 test('försvararens eget FV styr räckvidd till en allierad även vid reaktion',()=>{
  const {env,api,target,caster}=harness();
  const mage={...target,id:'mage',q:151};
  env.combatants.push(mage);
  env.combatSpellOptions=actor=>actor===mage?[{name:'ANTIMAGI',fv:15,school_fv:5,range_text:'Sx10 rutor'}]:[];
  expect(api.combatAntimagicOptions(caster,[target.id])).toHaveLength(1);
  mage.q=152;
  expect(api.combatAntimagicOptions(caster,[target.id])).toHaveLength(0);
 });
 test.each([['perfect',1],['fumble',3],['fail',1]])('Antimagi vid EG 3 och %s kostar %i PSY',async(outcome,cost)=>{
  const {env,api}=harness(),spent=[];
  env.document.getElementById=()=>({value:'3'});
  env.combatExpertRoll=async()=>({outcome,success:outcome==='perfect',roll:outcome==='perfect'?1:20});
  env.combatSpendMagicPsy=async(_,amount)=>spent.push(amount);
  await api.combatChooseAntimagic('target','spell','target');
  expect(spent).toEqual([cost]);
 });
 test('snedtändning i Antimagi hör till reaktionen och använder försvararens EG',async()=>{
  const {env,api,writes}=harness();
  const dice=[16,2];
  env.document.getElementById=()=>({value:'3'});
  env.aleaMishaps={resolve:(actor,d,r)=>resolve(actor,d,r,async()=>dice.shift())};
  env.combatExpertRoll=async()=>({outcome:'fumble',success:false,roll:20});
  await api.combatChooseAntimagic('target','spell','target');
  const reaction=writes.find(w=>w.path.includes('id=eq.new-reaction')&&w.body.status==='resolved');
  expect(reaction.body.result).toMatchObject({psy_cost:3,mishap:{kind:'brain_injury',sum:19,loss:2}});
  expect(dice).toEqual([]);
 });
 test('motstånd använder EG mot EG och kan reflektera',()=>{
  const a=harness().api;
  expect(a.combatAntimagicEgResistance(2,2,12)).toMatchObject({target:10,penetrates:false});
  expect(a.combatAntimagicEgResistance(5,1,12)).toMatchObject({target:14,penetrates:true});
 });
 test('reaktionsrutan visar Antimagi, effektgrad och Avstå',()=>{
  const html=harness().api.combatAntimagicPromptHtml();
  expect(html).toContain('Kasta Antimagi');expect(html).toContain('Avstå Antimagi');
 });
 test('försvarsmagin förbrukar handling och reflekterar direkt skada till kastaren',async()=>{
  const x=harness();await x.api.combatChooseAntimagic('target','spell','target');
  expect(x.writes.some(w=>w.body?.source_data?.action_key==='antimagic_reaction')).toBe(true);
  expect(x.writes.some(w=>w.body?.result?.antimagic?.reflected===true)).toBe(true);
  expect(x.damage).toEqual(['caster']);
 });
 test('avstående låter besvärjelsen slå ordinarie mål',async()=>{
  const x=harness();await x.api.combatDeclineAntimagic('spell');
  expect(x.damage).toEqual(['target']);
  expect(x.writes.some(w=>w.body?.source_data?.action_key==='antimagic_reaction')).toBe(false);
 });
 test('förhindrar turbyte medan antimagi väntar och fångar effekt före upplösning',()=>{
  expect(source).toContain('!combatPendingParryOpportunity()&&!combatPendingAntimagic()');
  expect(source).toContain("await combatDeferForAntimagic(actor,action,result,[target.id],'status')");
  expect(source).toContain("await combatDeferForAntimagic(actor,action,result,affected,'area')");
  expect(source).toContain("await combatDeferForAntimagic(actor,action,result,accepted.map(t=>t.target_id),'damage')");
 });
});

test('ÖKA retains the chosen attribute and extended duration when Antimagi is declined',async()=>{
 const {env,action,writes,api}=harness();
 env.combatEffectRegistry=[{code:'spell_oka',id:'increase',active:true}];
 env.combatSpellDurationRounds=()=>null;
 action.source_data={spell_name:'ÖKA',spell_fv:13,effect_grade:2,duration_eg:1,
  effect_attribute:'STY',magic_binding:{attribute_spell:true,code:'spell_oka'}};
 Object.assign(action.result,{antimagic_kind:'status',target_id:'target'});
 await api.combatDeclineAntimagic('spell');
 const effect=writes.find(x=>x.path==='combatant_effects').body;
 expect(effect).toMatchObject({strength:2,parameters:{attribute:'STY',points_per_eg:1},expires_round:null});
 expect(writes.find(x=>x.body?.status==='resolved').body.result).toMatchObject({duration_seconds:390,attribute_delta:2});
});
