import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {earthGraph,earthRoutes} from '../features/map/jordvag.js';
const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const fn=name=>runtime.slice(runtime.indexOf('function '+name+'('),runtime.indexOf('\n}',runtime.indexOf('function '+name+'('))+2);
const actor={id:'lyra',q:0,r:0},rules={
 neighbors:(x,y)=>[[x+1,y],[x,y+1],[x-1,y],[x,y-1]],occupied:()=>false,mental:()=>true,
 cells:(_,q,r)=>[{q,r}],air:()=>false,round:7,remaining:3
};
function plan(edges,options={},cells=[],flight=false){
 const r={...rules,...options};
 const terrain=new Map(edges.flatMap(([x,y,a,b])=>[[x+','+y,{}],[a+','+b,{}]]));
 for(const [key,value] of cells)terrain.set(key,value);
 return earthRoutes(actor,earthGraph({...actor,edges,round:7,remaining:r.remaining}),terrain,10,flight,r);
}
describe('Jordväg',()=>{
 it('uses the actual recipient, touch, no invented SR conversion and no grade multiplier',()=>{
  const ctx={combatants:[actor,{id:'astrid',q:1},{id:'remote',q:2}],combatEffectIsActive:e=>e.active,
   combatActiveEffects:[{combatant_id:'lyra',strength:7,active:true}],
   combatEffectDefinition:()=>({active:true,code:'spell_jordvag'}),activeCombat:{round_number:7},
   combatFootprintDistance:(_,target)=>target.q,combatHasLineOfSight:()=>true};
  runInNewContext(['combatMagicBinding','combatSpellEffectTargets','combatSpellRuleDurationRounds','combatJordvag','combatJordvagRemaining'].map(fn).join('\n'),ctx);
  const binding=ctx.combatMagicBinding({name:'JORDVÄG'});
  expect(binding).toMatchObject({kind:'status',code:'spell_jordvag',requires_resistance:false});
  expect(ctx.combatMagicBinding({spell_key:'jordvag'})).toEqual(binding);
  const action={source_data:{magic_binding:binding,range_text:'Sx10',duration_text:'Sx1 SR',effect_grade:7}};
  expect(ctx.combatSpellRuleDurationRounds(action)).toBeNull();
  expect(ctx.combatSpellEffectTargets(actor,action).map(t=>t.id)).toEqual(['lyra','astrid']);
  expect(ctx.combatJordvag(actor)).toBe(true);
  expect(ctx.combatJordvag(ctx.combatants[1])).toBe(false);
  expect(ctx.combatJordvagRemaining({state:{jordvag:{round:7,used:2}}})).toBe(1);
  expect(ctx.combatJordvagRemaining({state:{jordvag:{round:6,used:3}}})).toBe(3);
  ctx.combatActiveEffects[0].active=false;
  expect(ctx.combatJordvag(actor)).toBe(false);
 });
 it('keeps a longer path with steps to spare, including the exit, and charges outdoor moves normally',()=>{
  const paths=plan([[0,0,1,0,true],[1,0,2,0,true],[2,0,3,0,true],[3,0,4,0,true],
   [0,0,0,1,false],[0,1,1,1,false],[1,1,2,1,false],[2,1,2,0,false]]);
  expect(paths.routes.get('2,0')).toMatchObject({cost:2,earth:2});
  expect(paths.routes.get('4,0')).toMatchObject({cost:6,earth:2});
  expect(paths.routes.get('4,0').path[0]).toEqual({q:0,r:1});
  expect(plan([[0,0,1,0,true]],{remaining:0}).has('1,0')).toBe(false);
  expect(plan([[0,0,1,0,false]],{remaining:0}).has('1,0')).toBe(true);
  expect(plan([[1,0,0,0,true]]).get('1,0')).toBe(1);
 });
 it('keeps occupied cells, magical areas, fear, missing edges and offset obstacles closed',()=>{
  const e=[[0,0,1,0,true]];
  for(const settings of [{occupied:()=>true},{mental:()=>false},{round:8},{cells:()=>[{q:1,r:0},{q:1,r:1}]}]){
   expect(plan(e,settings).has('1,0')).toBe(false);
  }
  for(const cell of [{earth_obstructed:true},{earth_tile_blocked:true}])
   expect(plan(e,{},[['1,0',cell]]).has('1,0')).toBe(false);
  expect(plan(e,{},[['1,0',{earth_difficult:true}]]).get('1,0')).toBe(2);
  expect(plan([...e,[0,1,1,1,true]],{cells:()=>[{q:1,r:0},{q:1,r:1}]}).routes.get('1,0').earth).toBe(1);
 });
});
