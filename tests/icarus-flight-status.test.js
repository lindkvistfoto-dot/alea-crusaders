import {sigilFrame} from '../features/map/casting-sigil.js';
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

it('rotates and breathes during preparation, adds gold when ready and contracts at release',()=>{
 const first=sigilFrame(0,null,false),peak=sigilFrame(1.12,null,false);
 const low=sigilFrame(2.24,null,false),ready=sigilFrame(2.24,.8,false);
 expect(peak.size).toBeGreaterThan(first.size);
 expect(low.rotation).toBeGreaterThan(peak.rotation);
 expect(peak.pulse-low.pulse).toBeGreaterThan(.5);
 expect(low.ready).toBe(0);
 expect(ready.ready).toBe(1);
 expect(ready.gold).toBeGreaterThan(low.gold);
 expect(sigilFrame(2.4,.96,false,.16).size).toBeLessThan(ready.size);
 expect(sigilFrame(2.6,1.16,false,.32).visibility).toBe(0);
});
it('keeps both stages motionless for reduced motion while retaining the change of state',()=>{
 expect(sigilFrame(0,null,true)).toEqual(sigilFrame(60,null,true));
 expect(sigilFrame(5,0,true)).toEqual(sigilFrame(70,65,true));
 expect(sigilFrame(5,0,true).ready).toBe(1);
 expect(sigilFrame(5,null,true).ready).toBe(0);
});
