import {it,expect,vi,afterEach} from 'vitest';
import {installPlayerTurns} from '../features/map/adventure-player-turns.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
async function client({gm=false,serverTurns=true,deliver,syncCommitted}={}){
  vi.useFakeTimers();
  const actor={id:'a',source_type:'character',q:3,r:5},win={addEventListener(){}};
  const globals={window:win,document:{querySelector:()=>null,hidden:false,getElementById:()=>null},
    combatPendingParryOpportunity:()=>null,combatPendingAntimagic:()=>null,combatActiveActor:()=>actor,
    activeCombat:{id:'f',round_number:1,status:'active'},combatants:[actor],combatChosenAction:()=>null,
    combatCanEndTurn:()=>true,combatMovementPlanningActor:()=>actor,combatMovementPlan:{q:4,r:5,cost:1,overflight:false},
    combatMovementHexPath:()=>({cost:1,path:[{q:4,r:5}]}),combatFlightCapabilities:()=>({ignore_terrain:false}),
    renderCombat:vi.fn(),combatCloseRowActionMenu:vi.fn(),combatPlayerSyncBusy:false,combatPollPlayerView:vi.fn(async()=>{actor.q=4;})};
  for(const [key,value] of Object.entries(globals))vi.stubGlobal(key,value);
  const sent=[];
  const rpc=vi.fn(async(name,p)=>{
    expect(name).toBe('adventure_player_turn');
    if(p.operation==='watch')return {committed:'saved'};
    if(p.operation==='state')return {owned:['a'],active:'a',round:1,summons:[],ticket:sent.length?'mine':null,
      version:'v'+sent.length,board:'b'+sent.length,busy:false,result:sent.length?'done':null};
    if(p.operation==='send'){sent.push(p.args);return deliver?deliver():{ticket:'mine',committed:true};}
    throw Error('Unexpected '+p.operation);
  });
  const api=installPlayerTurns({id:'f',active:true,presented:true,gm},rpc,{serverTurns,syncCommitted});
  await api.start();
  return {api,win,sent,rpc,...globals};
}
it('plays a move and a handoff without any GM calls or timer advance',async()=>{
  const v=await client();
  await v.win.commitCombatMovementPlan();
  expect(await v.win.endCombatTurn(null,'a')).toBe(true);
  expect(v.sent).toMatchObject([{server:true,version:'v0',command:{kind:'move',path:[[4,5]]}},
    {server:true,version:'v1',command:{kind:'end'}}]);
  expect(v.combatPollPlayerView).toHaveBeenCalledTimes(2);
  v.api.stop();
});
it('does not send an order twice on lost receipt or rapid second click',async()=>{
  const v=await client({deliver:()=>{throw Error('offline');}});
  await Promise.all([v.win.endCombatTurn(null,'a'),v.win.endCombatTurn(null,'a')]);
  expect(v.sent).toHaveLength(1);
  expect(v.combatPollPlayerView).toHaveBeenCalledTimes(1);v.api.stop();
});
it('reconciles an accepted receipt even if the GM opens later and retries a busy read',async()=>{
  const syncCommitted=vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const v=await client({gm:true,syncCommitted});
  await v.api.refresh();await v.api.refresh();await v.api.refresh();
  expect(syncCommitted).toHaveBeenCalledTimes(2);
  expect(v.rpc.mock.calls.every(([,args])=>args.operation==='watch')).toBe(true);
  v.api.stop();
});
it('keeps older clients and ordinary attack choices compatible with the GM queue',async()=>{
  const v=await client({serverTurns:false,deliver:()=>({ticket:'mine'})});
  expect(await v.win.endCombatTurn(null,'a')).toBe(true);
  expect(v.sent[0]).not.toHaveProperty('server');v.api.stop();
  const w=await client({deliver:()=>({ticket:'mine'})});
  expect(await w.win.rollCombatAttack('a','b')).toBe(true);
  expect(w.sent[0]).not.toHaveProperty('server');w.api.stop();
});

it('refreshes a delayed board after a committed move without submitting it again',async()=>{
  const v=await client();
  v.combatPollPlayerView.mockResolvedValueOnce(undefined);
  await v.win.commitCombatMovementPlan();
  expect(v.combatants[0].q).toBe(4);
  expect(v.sent).toHaveLength(1);
  expect(v.combatPollPlayerView).toHaveBeenCalledTimes(2);
  v.api.stop();
});
