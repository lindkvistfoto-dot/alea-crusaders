import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {cells,metrics,plan,sections,groups,damage} from '../features/combat/stone-wall.js';
const runtime=readFileSync('features/combat/runtime.js','utf8');
const data={effect_grade:1,wall_axis:0,spell_fv:16,area_center:{q:3,r:5},magic_binding:{kind:'area',code:'area_stenvagg',supported:true}};
const area={combat_id:'encounter',source_combatant_id:'lyra',effect_id:'wall',applied_round:4,expires_round:null,parameters:{source_action_id:'cast'}};
const section=(start,end)=>runtime.slice(runtime.indexOf(start),runtime.indexOf(end,runtime.indexOf(start)));
const board=cells({...data,effect_grade:2}).map(({q,r})=>({q,r,x:q,y:r,key:[q,r].join(',')}));
describe('Stenvägg',()=>{
 it('one center, matched wings, contiguous on all three axes and unchanged ground footprint',()=>{
  for(const eg of [1,2,3,4,8])for(const axis of [0,1,2]){
   const line=cells({...data,effect_grade:eg,wall_axis:axis});
   expect(line).toHaveLength(2*eg+1);
   expect(line[eg]).toEqual({q:3,r:5,offset:0});
   for(const [i,p] of line.entries()){
    const b=line.at(-1-i);
    expect([p.q+b.q,p.r+b.r]).toEqual([6,10]);
    if(i>0){
     const x=p.q-line[i-1].q,y=p.r-line[i-1].r;
     expect(Math.max(Math.abs(x),Math.abs(y),Math.abs(x+y))).toBe(1);
    }
   }
  }
 });
 it('uses the spell FV for both reach and exact time, ignoring a stale school value',()=>{
  const cast={...data,spell_fv:13,school_fv:10,wall_s:16};
  const ready=(d,edge)=>plan(d,board,new Set(),h=>h.offset===1?edge:4,{width:20,height:20}).reason;
  expect(metrics(cast)).toEqual({fv:13,range:6,seconds:195});
  expect(ready(cast,6)).toBe('');
  expect(ready(cast,7)).toMatch(/räckvidd/);
  expect(sections(cast,area).map(row=>row.parameters.seconds)).toEqual([195,195,195]);
  expect(ready({...cast,spell_fv:null},4)).toMatch(/FV/);
  expect(()=>sections({...cast,spell_fv:0},area)).toThrow(/FV/);
  const ctx={aleaStoneWall:globalThis.aleaStoneWall};
  runInNewContext(section('function combatSpellRangeHexes(', 'function combatFireballTargets('),ctx);
  expect(ctx.combatSpellRangeHexes({}, {source_data:cast})).toBe(6);
 });
 it('checks both ends before committing any area, including occupied multihex cells',()=>{
  const ready=(cells=board,occ=[],distance=p=>p.q)=>plan(data,cells,new Set(occ),distance,{width:20,height:20}).reason;
  expect(ready()).toBe('');
  expect(ready(board.slice(2))).toMatch(/kartan/);
  expect(ready(board,['4,5'])).toMatch(/fria/);
  expect(ready(board,[],c=>c.q*2+1)).toMatch(/räckvidd/);
  expect(ready(board.map(c=>c.q===2?{...c,movement_mode:'blocked'}:c))).toMatch(/fria/);
 });
 it('keeps damaged sections solid until 0 KP and preserves a gap across reload',()=>{
  const set=sections(data,area);
  expect(set.map(a=>[a.center_q,a.center_r,a.radius,a.parameters.hp,a.parameters.seconds])).toEqual([[2,5,0,45,240],[3,5,0,45,240],[4,5,0,45,240]]);
  expect(()=>damage(set[1],-3)).toThrow();
  Object.assign(set[1],damage(set[1],15));
  expect(set[1]).toMatchObject({status:'active',parameters:{hp:30}});
  Object.assign(set[1],damage(set[1],30));
  const live=groups(JSON.parse(JSON.stringify(set)).reverse().filter(a=>a.status!=='removed'));
  expect(live.get('cast').map(a=>a.parameters.offset)).toEqual([-1,1]);
 });
 it('applies the terrain only on the wall and only during the selected rounds',()=>{
  const rows=sections(data,{...area,status:'active',expires_round:6});
  const env={activeCombat:{round_number:4},combatAreaEffects:rows,combatEffectDefinition:()=>({code:'area_stenvagg',active:true,target_type:'hex',
   modifiers:{type:'area_terrain',movement_mode:'blocked',sight_mode:'blocked'}}),
   combatAxialDistance:(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r))};
  runInNewContext(section('function combatAreaActive(','async function combatTickAreaStay(')+section('function combatTerrainIsWall(','function combatIgnoresSightObstacle('),env);
  expect(env.combatAreaTerrainForHex(3,5)).toEqual({movement:'blocked',sight:'blocked',stone:true});
  expect(env.combatTerrainIsWall(env.combatAreaTerrainForHex(2,5))).toBe(true);
  expect(env.combatAreaTerrainForHex(3,6).movement).toBe('free');
  rows[1].status='removed';expect(env.combatAreaTerrainForHex(3,5).sight).toBe('clear');
  expect(env.combatAreaTerrainForHex(4,5).movement).toBe('blocked');
  env.activeCombat.round_number=7;expect(env.combatAreaTerrainForHex(4,5).movement).toBe('free');
 });
 it('uses the area cast, honors the roll and Beskyddare, and inserts the entire line in one request',async()=>{
  for(const [success,blocked,count] of [[false,false,0],[true,true,0],[true,false,1]]){
   const posted=[];
   const env={aleaStoneWall:globalThis.aleaStoneWall,combatCannotAct:()=>false,combatStonePlan:()=>({reason:''}),
    combatRuntimeHexCells:()=>board,combatFootprintDistance:()=>3,combatSpellRangeHexes:()=>8,combatHasLineOfSight:()=>true,
    combatEffectRegistry:[{code:'area_stenvagg',id:'wall',active:true}],combatExpertRoll:()=>({success}),combatSpellActualPsyCost:()=>1,
    combatPayForSpell:()=>{},combatAwardSpellErf:()=>{},activeCombat:{id:'encounter',round_number:4},combatResolveBeskyddarePassage:()=>({blocked}),
    combatDeferForAntimagic:()=>false,combatSpellDurationRounds:()=>2,centralCampaignId:'campaign',
    dbJson:(url,opts)=>{if(url==='combat_area_effects')posted.push(JSON.parse(opts.body));},
    combatOutcomeLabel:()=>'',loadActiveCombat:()=>{}};
   runInNewContext(section('async function combatCastAreaSpell(','function combatPlaySpellAnimation(')+section('function combatMagicBinding(','function combatMagicDamageFormula('),env);
   expect(env.combatMagicBinding({name:'STENVÄGG (F)'}).code).toBe('area_stenvagg');
   await env.combatCastAreaSpell({id:'lyra'},{source_data:data,id:'cast'});
   expect(posted.length).toBe(count);
   if(count)expect(posted[0]).toEqual(sections(data,{...area,expires_round:5,campaign_id:'campaign',parameters:{...area.parameters,damage_on_enter:0,damage_on_stay:0,damage_on_exit:0}}));
  }
 });
});
