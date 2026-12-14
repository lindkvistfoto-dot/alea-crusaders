import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {total,valid,measure} from '../features/combat/spell-grades.js';

import {elementalRounds} from '../features/map/elemental-rounds.js';

const runtime=readFileSync('features/combat/runtime.js','utf8');
const body=(a,b)=>runtime.slice(runtime.indexOf(a),runtime.indexOf(b,runtime.indexOf(a)));
const ctx={};
runInNewContext(body('function combatMagicCastingRules(','function combatMagicCastPreflight(')+
 body('function combatSpellRuleDurationRounds(','function combatItemMagicMultiplier('),ctx);
const base={spell_key:'eld',range_text:'S/2 rutor',duration_text:'S×1 SR',spell_fv:12,effect_grade:1};
const draft={spell_key:'eld',effect_grade:1,range_eg:0,duration_eg:2};
it('keeps strength and snapshot stable while charging for both extensions',()=>{
 const source_data={...base,...draft},action={source_data};
 expect(valid(base,draft)).toBe(true);
 expect(ctx.combatMagicCastingRules({},total(source_data))).toMatchObject({effect_grade:3,cl_modifier:-4,psy_cost:3});
 expect(['success','fail','perfect','fumble'].map(x=>ctx.combatSpellActualPsyCost(action,x,1))).toEqual([3,1,1,3]);
 expect(elementalRounds(action)).toEqual({rounds:36});
 expect(elementalRounds({...action,result:{summon_rounds:36}})).toEqual({rounds:36});
 expect(ctx.combatSpellDurationRounds(action)).toBe(36);
 expect(ctx.combatSpellDurationRounds({source_data:base})).toBe(12);
});
it('rounds short range before adding each extra base and retains fractions of time and km',()=>{
 const data={...base,area_center:{q:3,r:2},spell_fv:13,duration_text:'S/4 minuter',range_eg:1,duration_eg:1};
 runInNewContext(body('function combatSpellRangeHexes(','function combatFireballTargets('),ctx);
 expect(ctx.combatSpellRangeHexes(null,{source_data:data})).toBe(12);
 expect(measure(data,'range')).toBe('12 rutor');
 expect(measure(data,'duration')).toBe('6,5 minuter');
 expect(measure({...data,range_text:'S/4 km',range_eg:2},'range')).toBe('9,75 km');
});
it('rejects stale spells, items, non-extendable categories and invalid numbers',()=>{
 for(const data of [{item_magic:{}},{effect_duration_rounds:1},{spell_key:'other'},{duration_text:'Konc.'},
  {duration_text:'Omedelbar'},{duration_text:'Permanent'}])expect(valid({...base,...data},draft)).toBe(false);
 for(const range_text of ['Personlig','Beröring','20 rutor'])expect(valid({...base,range_text},{...draft,range_eg:1})).toBe(false);
 for(const range_eg of [-1,1.2,true,'3',Number.MAX_SAFE_INTEGER])expect(valid(base,{...draft,range_eg})).toBe(false);
 expect(valid(base,{...draft,effect_grade:0})).toBe(false);
});
