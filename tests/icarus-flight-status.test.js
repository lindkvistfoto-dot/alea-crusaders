import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const fn=name=>runtime.slice(runtime.indexOf('function '+name+'('),runtime.indexOf('\n}',runtime.indexOf('function '+name+'('))+2);
it('binds distinct effects and shows a rune only for a pending non-quick cast',()=>{
 const ctx={};runInNewContext(fn('combatPreparing')+'\n'+fn('combatMagicBinding'),ctx);
 for(const [name,code] of [['LUFTVÄG','spell_luftvag'],['FLYGA','spell_flyga']]){
  expect(ctx.combatMagicBinding({name})).toMatchObject({kind:'status',code,requires_resistance:false});
 }
 const action={status:'planned',source_data:{casting_spell:true}};
 expect(ctx.combatPreparing(action)).toBe(true);
 expect(ctx.combatPreparing({...action,status:'resolved'})).toBe(false);
 expect(ctx.combatPreparing({...action,source_data:{spell_prepared:true}})).toBe(false);
 action.source_data.magic_casting={quick:true};
 expect(ctx.combatPreparing(action)).toBe(false);
});
