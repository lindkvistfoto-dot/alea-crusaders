import {it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {elementalRounds,firstTurns,expiring,playDepartures} from '../features/map/elemental-rounds.js';
const runtime=readFileSync('features/combat/runtime.js','utf8');
const body=(a,b)=>runtime.slice(runtime.indexOf(a),runtime.indexOf(b,runtime.indexOf(a)));
const spirit=(id,sort_order,state={})=>({id,sort_order,status:'active',visible_to_players:true,q:0,r:1,current_kp:3,
 state:{summon_first_round:2,summon_last_round:2,summon_element:'eld',summoning_action_id:'cast',...state}});
it('uses the unmodified spell FV for S, independent of school, EG, CL and number of creatures',()=>{
 const source_data={spell_fv:12,school_fv:7,school_value:9,effect_grade:4};
 expect(elementalRounds({source_data,result:{fv:6}})).toEqual({rounds:12});
 const item={item_magic:{effect_multiplier:4},spell_fv:'5',effect_grade:1};
 expect(elementalRounds({source_data:item})).toEqual({rounds:5});
 expect(elementalRounds({source_data:item,result:{summon_rounds:3}})).toEqual({rounds:3});
});
it.each([undefined,null,0,-1,'',true,1.5,'12abc',10000])('rejects invalid spell FV %s without guessing from EG or school',spell_fv=>{
 const source_data={spell_name:'Eld',spell_fv,effect_grade:4,school_fv:12};
 expect(elementalRounds({source_data}).error).toContain('FV saknas för Eld');
});
it('appends deployed summons once in cast order and then uses ordinary initiative',()=>{
 const a=spirit('a',1),b=spirit('b',2),old=spirit('old',0,{summon_bond:'earlier'}),
  hero=spirit('hero',0),reserve=spirit('reserve',3,{in_reserve:true});
 hero.state={initiative_rank:1};
 const hidden={...spirit('hidden',3),visible_to_players:false};
 const env={aleaElementals:{firstTurns},combatants:[b,reserve,old,a,hidden,hero],
  activeCombat:{round_number:2,initiative:{status:'resolved',order:['hero']}}};
 runInNewContext(body('function combatIsOnBattlefield(','function combatInitiativeColors(')+
   body('function combatTurnOrderIds(','function combatCanEndTurn('),env);
 expect([...env.combatTurnOrderIds()]).toEqual(['hero','a','b']);
 expect(expiring([reserve,a,hidden,{...b,status:'dead'}],2)).toEqual([a]);
 env.activeCombat.round_number=3;
 expect([...env.combatTurnOrderIds()]).toEqual(['hero']);
 a.state.initiative_rank=1;env.activeCombat.initiative.order=['a','hero'];
 expect([...env.combatTurnOrderIds()]).toEqual(['a','hero']);
});
it('zooms to visible tokens in order and restores the original view even on interruption',async()=>{
 const original='20 50 600 400',seen=[];
 let view=original;
 const tokens=['a','b'].map(id=>({dataset:{tokenId:id},isConnected:true,animate:()=>({cancel:vi.fn()}),
   getBoundingClientRect:()=>({x:100,y:100,width:50,height:30})}));
 const svg={isConnected:true,getAttribute:()=>view,setAttribute:(_,v)=>view=v,querySelectorAll:()=>tokens,
   getScreenCTM:()=>({inverse:()=>({})}),createSVGPoint:()=>({matrixTransform(){return this}})};
 const run=(active,ignite)=>playDepartures([spirit('a',1),spirit('b',2)],{querySelector:()=>svg},active,ignite,async()=>{});
 await run(()=>false,()=>{throw Error('reduced motion')});
 await run(()=>true,row=>{seen.push([row.id,view]);return true});
 expect(seen).toEqual([['a','-25 15 300 200'],['b','-25 15 300 200']]);
 expect(view).toBe(original);
 await expect(run(()=>true,()=>{throw Error('interrupted')})).rejects.toThrow('interrupted');
 expect(view).toBe(original);
});
it.each([false,true])('protects against double clicks during departure, independent playback %s',async ahead=>{
 const events=[],hero={id:'a'},gate=Promise.withResolvers();
 const env={
  window:{},aleaAheadRoll:ahead,activeCombat:{id:'fight',active_actor_id:'a',round_number:2,status:'active'},
  combatants:[hero],centralCampaignId:'campaign',combatMovementPlan:null,
  aleaElementals:{depart:async round=>{events.push('exit '+round);await gate.promise;}},
  combatActiveActor:()=>hero,combatCanEndTurn:()=>true,combatCloseRowActionMenu(){},
  combatTurnOrderIds:()=>['a'],combatTickAreaStay:async()=>{},combatTickOngoingEffects:async()=>{},
  dbJson:async key=>events.push(key.split('?')[0]),combatMovementMaximum:()=>10,
  combatInitiativeEligible:()=>true,loadActiveCombat:async()=>{},
  combatRollAndApplyInitiative:async()=>events.push('initiative'),alert:msg=>{throw Error(msg)}
 };
 runInNewContext(body('let combatRoundClosePrompt=','async function loadActiveCombat('),env);
 const first=env.endCombatTurn(null,'a');
 await env.endCombatTurn(null,'a');
 await new Promise(resolve=>setTimeout(resolve,0));
 if(ahead)expect(events).toEqual(['combat_log','exit 2','combatants','combat_instances','initiative']);
 else expect(events).toEqual(['combat_log','exit 2']);
 gate.resolve();await first;
 expect(events).toEqual(['combat_log','exit 2','combatants','combat_instances','initiative']);
});
