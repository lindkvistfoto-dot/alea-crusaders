import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';
import {recordedDiceNotation} from '../src/features/dice/recorded-initiative.js';

const src=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));

it('uses only validated authoritative T10 faces as playback notation',()=>{
 expect(recordedDiceNotation([10,7,9])).toBe('3d10@10,7,9');
 for(const bad of [[],[0],[11],['4'],[2.2],[null],Array(21).fill(1)])expect(()=>recordedDiceNotation(bad)).toThrow();
});

it('tints by which side actually rolls, not attack versus defense, and hides private rolls',()=>{
 const env={};
 runInNewContext(range('const COMBAT_ROLL_LABELS=', 'function combatClearDiceTag('),env);
 const hero={name_snapshot:'Astrid',side:'heroes',source_type:'character',visible_to_players:true};
 const foe={name_snapshot:'Skelettvakt',side:'enemies',source_type:'monster',visible_to_players:true};
 const hidden={...foe,visible_to_players:false};
 expect(env.combatDicePresentation({kind:'attack',roller:hero,target:foe})).toMatchObject({
  label:'Färdighetsslag',tone:'hero',themeColor:'#a8b68c',publicRoll:true
 });
 expect(env.combatDicePresentation({kind:'shield',roller:hero,target:foe})).toMatchObject({label:'Sköldparering',tone:'hero'});
 expect(env.combatDicePresentation({kind:'parry',roller:foe,target:hero,confirmation:true}))
  .toMatchObject({label:'Parering · kontroll',tone:'enemy',themeColor:'#c48f80'});
 expect(env.combatDicePresentation({kind:'damage',roller:foe,target:hero})).toMatchObject({label:'Skada',tone:'enemy'});
 expect(env.combatDicePresentation({kind:'body',roller:foe,target:hero})).toMatchObject({label:'Kroppsdel',tone:'enemy'});
 expect(env.combatDicePresentation({kind:'attack',roller:hidden,target:hero})).toEqual({hidden:true});
 expect(env.combatDicePresentation({kind:'shield',roller:hero,target:hidden})).toEqual({hidden:true});
 expect(env.combatDicePresentation({kind:'attack',roller:hidden,target:hero},true)).toMatchObject({publicRoll:false});
});

it('does not evaluate a random fallback for a supplied initiative result',()=>{
 const ctx={combatEffectiveAttribute:()=>12,combatNumber:(val,fallback)=>val??fallback,combatRollD10:()=>{throw new Error('random fallback was used')}};
 runInNewContext(range('const COMBAT_INITIATIVE_DICE_COLOR=', 'function combatInitiativeEntries('),ctx);
 const row={id:'a',q:1,r:2,state:{},name_snapshot:'Astrid'};
 expect(ctx.combatBuildInitiative([row],new Map([['a',10]])).results).toMatchObject([{die:10,total:22,rank:1}]);
});


it('leaves time to read a settled label in a chained attack without delaying the first roll',()=>{
 const env={};
 runInNewContext(range('function combatReadableDiceDelay(', 'function combatShowDiceHost('),env);
 expect(env.combatReadableDiceDelay(null,1000)).toBe(0);
 expect(env.combatReadableDiceDelay(1000,1150)).toBe(650);
 expect(env.combatReadableDiceDelay(1000,1150,true)).toBe(270);
 expect(env.combatReadableDiceDelay(1000,1900)).toBe(0);
});
