import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';
import {recordedDiceNotation,recordedDiceColors} from '../src/features/dice/recorded-initiative.js';

const src=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));

it('uses only validated authoritative T10 faces as playback notation',()=>{
 expect(recordedDiceNotation([10,7,9])).toBe('3d10@10,7,9');
 for(const bad of [[],[0],[11],['4'],[2.2],[null],Array(21).fill(1)])expect(()=>recordedDiceNotation(bad)).toThrow();
});

it('uses only validated palette entries for the original faces, with ivory for invalid colors',()=>{
 expect(recordedDiceColors([10,5,7,2],['#D7544D','#4f86c6','url(example)'])).toEqual([
  '#d7544d','#4f86c6','#ded1a6','#ded1a6'
 ]);
});
it('keeps the same participant colors when turn order changes and omits hidden dice',()=>{
 const ctx={combatNumber:(val,fallback)=>val??fallback};
 runInNewContext(range('const COMBAT_INITIATIVE_DICE_COLOR=', 'function combatInitiativeDiceMap('),ctx);
 const entries=rows=>Object.fromEntries(ctx.combatInitiativeEntries(rows).map(row=>[row.combatant_id,row.color]));
 const a={id:'a',q:1,r:2,state:{}},b={id:'b',q:2,r:3,state:{}},hidden={...a,id:'0',visible_to_players:false};
 expect(entries([b,hidden,a])).toEqual({a:'#d7544d',b:'#4f86c6'});
 expect(entries([b,hidden,a])).toEqual(entries([a,b]));
 expect(entries([{...a,side:'heroes',source_type:'npc'},b]).a).toBe('#102e52');
});

it('tints by which side actually rolls, not attack versus defense, and hides private rolls',()=>{
 const env={};
 runInNewContext(range('const COMBAT_ROLL_LABELS=', 'function combatClearDiceTag('),env);
 const hero={name_snapshot:'Astrid',side:'heroes',source_type:'character',visible_to_players:true};
 const foe={name_snapshot:'Skelettvakt',side:'enemies',source_type:'monster',visible_to_players:true};
 const hidden={...foe,visible_to_players:false};
 const summon={...hero,name_snapshot:'Eldsalamander',source_type:'npc',state:{summon_template_key:'eldsalamander_frammanad'}};
 for(const kind of ['attack','damage','magic','parry']){
  expect(env.combatDicePresentation({kind,roller:summon,target:foe})).toMatchObject({
   tone:'npc',themeColor:'#102e52',publicRoll:true
  });
 }
 expect(env.combatDicePresentation({kind:'attack',roller:{...summon,side:'enemies'},target:hero})).toMatchObject({tone:'enemy'});
 expect(env.combatDicePresentation({kind:'attack',roller:hero,target:foe})).toMatchObject({
  label:'Attack',tone:'hero',themeColor:'#24543d',publicRoll:true
 });
 expect(env.combatDicePresentation({kind:'shield',roller:hero,target:foe})).toMatchObject({label:'Sköldparering',tone:'hero'});
 expect(env.combatDicePresentation({kind:'parry',roller:foe,target:hero,confirmation:true}))
  .toMatchObject({label:'Kontrollslag',tone:'enemy',themeColor:'#6d2723'});
 expect(env.combatDicePresentation({kind:'damage',roller:foe,target:hero})).toMatchObject({label:'Skada',tone:'enemy'});
 expect(env.combatDicePresentation({kind:'body',roller:foe,target:hero})).toMatchObject({label:'Träffområde',tone:'enemy'});
 expect(env.combatDicePresentation({kind:'attack',roller:hidden,target:hero})).toEqual({hidden:true});
 expect(env.combatDicePresentation({kind:'shield',roller:hero,target:hidden})).toEqual({hidden:true});
 expect(env.combatDicePresentation({kind:'attack',roller:hidden,target:hero},true)).toMatchObject({publicRoll:false});
});

it('does not evaluate a random fallback for a supplied initiative result',()=>{
 const ctx={combatEffectiveAttribute:()=>12,combatNumber:(val,fallback)=>val??fallback,combatRollD10:()=>{throw new Error('random fallback was used')}};
 runInNewContext(range('const COMBAT_INITIATIVE_DICE_COLOR=', 'function combatInitiativeEntries('),ctx);
 const row={id:'a',q:1,r:2,state:{},name_snapshot:'Astrid'};
 expect(ctx.combatBuildInitiative([row],new Map([['a',10]])).results).toMatchObject([{die:10,total:22,rank:1}]);
 expect(ctx.combatBuildInitiative([{...row,side:'heroes',source_type:'npc'}],new Map([['a',10]])).results)
  .toMatchObject([{die:10,total:22,rank:1,color:'#102e52'}]);
});


it('leaves time to read a settled label in a chained attack without delaying the first roll',()=>{
 const env={};
 runInNewContext(range('function combatReadableDiceDelay(', 'function combatShowDiceHost('),env);
 expect(env.combatReadableDiceDelay(null,1000)).toBe(0);
 expect(env.combatReadableDiceDelay(1000,1150)).toBe(650);
 expect(env.combatReadableDiceDelay(1000,1150,true)).toBe(270);
 expect(env.combatReadableDiceDelay(1000,1900)).toBe(0);
});

it('uses the adjusted FV and replaces the purpose for a confirmation',()=>{
 const env={},roller={name_snapshot:'Astrid',side:'heroes',source_type:'character'};
 runInNewContext(range('const COMBAT_ROLL_LABELS=', 'function combatClearDiceTag('),env);
 for(const [kind,title] of Object.entries({attack:'Attack',parry:'Parering',magic:'Besvärjelse',antimagic:'Antimagi'})){
  expect(env.combatDicePresentation({kind,roller,fv:13}).label).toBe(title+' · FV 13');
  expect(env.combatDicePresentation({kind,roller,fv:13,confirmation:true}).label).toBe('Kontrollslag');
 }
});

it.each([[8,4],[6,6],[3,6]])('keeps weapon T%i and bonus T%i separate even on identical physical dice',async(sides,bonus)=>{
 let groups;
 const env={combatDamageBonusSpec:()=>({qty:1,sides:bonus}),combatRollDice:async(specs,label,description)=>{
  groups=description.groups;
  return {rolls:[{value:1},{value:2},{value:4}]};
 }};
 runInNewContext(range('function combatParseDamageFormula(', 'function combatDamageBonusSpec(')+
   range('async function combatRollGrossDamage(', 'function combatDamageResultHtml('),env);
 const result=await env.combatRollGrossDamage({}, {}, {damage:'2T'+sides});
 expect(groups).toEqual([{kind:'weapon',qty:2,sides},{kind:'bonus',qty:1,sides:bonus}]);
 expect(result).toMatchObject({weaponValue:3,bonusValue:4,gross:7});
});

it('uses the skill name and effective FV in the dice tray, leaving free rolls unlabelled',()=>{
 const app=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
 let plate=null;
 const stage={parentElement:{append(node){plate=node}}};
 const env={$:id=>id==='diceStage'?stage:plate,document:{createElement:()=>({remove(){plate=null}})}};
 runInNewContext(app.slice(app.indexOf('function showTrayPlate('),app.indexOf('function positionTrayPlate(')),env);
 const skill={type:'skill',skillName:'Upptäcka fara',baseTarget:10,target:12};
 env.showTrayPlate(skill);
 expect(plate.textContent).toBe('Upptäcka fara · FV 12');
 env.showTrayPlate({...skill,skillPhase:'confirm'});
 expect(plate.textContent).toBe('Kontrollslag');
 env.showTrayPlate({type:'spell',target:15});
 expect(plate.textContent).toBe('Besvärjelse · FV 15');
 env.showTrayPlate(null);
 expect(plate).toBeNull();
});
