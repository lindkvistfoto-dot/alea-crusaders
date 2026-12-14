import {beforeAll,afterAll,beforeEach,afterEach,it,expect} from 'vitest';
import {id} from './fixtures/icarus-db.mjs';
import {serverDatabase} from './fixtures/player-server.mjs';

const fight=id(1),player=id(2),sl=id(3),other=id(4);
let db;
const row=async(text,args=[])=>(await db.query(text,args)).rows[0];
beforeAll(async()=>{db=await serverDatabase();},30000);
afterAll(()=>db.close());
beforeEach(()=>db.exec('begin'));
afterEach(()=>db.exec('rollback'));
async function call(op,args={},uid=player){
  await db.exec(`set local role authenticated;set local fixture.uid='${uid}'`);
  try{return (await row('select public.adventure_player_turn($1,$2,$3) v',[fight,op,args])).v;}
  finally{await db.exec('reset role').catch(()=>{});}
}
async function submit(command,actor=player,extra={}){
  const {version}=await call('state',{},actor);
  return call('send',{version,actor,server:true,command,...extra},actor);
}
const move={kind:'move',path:[[4,5],[5,5]],cost:2,q:5,r:5,overflight:false};
it('lets two independent players act, hand over and undo without a GM client',async()=>{
  await db.exec("insert into combat_hexes values ('"+fight+"',4,5,'difficult','')");
  const {version}=await call('state');
  expect(await submit({...move,cost:3})).toMatchObject({committed:true});
  expect(await row('select q,movement_remaining as left from combatants where id=$1',[player])).toEqual({q:5,left:'5'});
  expect(await row('select * from walks')).toEqual({steps:2});
  expect(await row('select * from cues')).toEqual({kind:'move',actor:player,path:[[3,5],...move.path]});
  expect(await submit({kind:'select',key:'other',note:'  Vinkar  '})).toMatchObject({committed:true});
  expect(await row('select result from combat_actions')).toEqual({result:{description:'Vinkar'}});
  const done=await submit({kind:'end'});
  expect(done.committed).toBe(true);
  expect((await call('state',{},other)).active).toBe(other);
  expect((await call('state',{},other)).ticket).toBeNull();
  expect(await call('watch',{},sl)).toEqual({ticket:null,committed:done.ticket});
  const {settings}=await row('select settings from combat_instances');
  expect(settings.turn_undo_last.combatants[0].q).toBe(3);
  expect(settings.turn_undo_current.combatants[0].q).toBe(5);
  expect(settings.turn_undo_current.actor_id).toBe(other);
  expect((await submit({kind:'end'},other)).committed).toBe(true);
  expect((await call('state')).active).toBe(id(9));
  await expect(call('send',{actor:player,command:move,version,server:true})).rejects.toThrow();
});
it('rolls one new round at the last player and preserves the previous checkpoint',async()=>{
  await db.exec(`update combat_instances set initiative='{"status":"resolved","order":["${id(9)}","${other}","${player}"]}'`);
  expect((await submit({kind:'end'})).committed).toBe(true);
  const {round_number,initiative,active_actor_id,settings}=await row('select * from combat_instances');
  expect(round_number).toBe(3);expect(initiative.order[0]).toBe(active_actor_id);
  expect(settings.turn_undo_last.round_number).toBe(2);
  expect(settings.turn_undo_current.round_number).toBe(3);
  expect(initiative.results).toHaveLength(3);
  for(const r of initiative.results)expect(r.total).toBe(r.smi+r.die);
});
it('updates shared exploration coordinates and charges a full move just once',async()=>{
  await db.exec("update combat_instances set settings=settings-'position_scope'");
  const path=[[4,5],[5,5],[6,5],[6,4],[7,4]];
  expect((await submit({...move,q:7,r:4,cost:5,path})).committed).toBe(true);
  expect((await row('select q from adventure_map_figures where id=$1',[player])).q).toBe(7);
  expect((await row('select source_data from combat_actions')).source_data.action_key).toBe('move_full');
  expect((await submit({kind:'end'})).committed).toBe(true);
});
for(const [title,cmd] of Object.entries({
  'nonadjacent':{...move,path:[[5,5]],cost:1},'cycle':{...move,path:[[4,5],[3,5]],q:3},
  'wrong cost':{...move,cost:1},'wrong target':{...move,q:9},
  'invalid note':{kind:'select',key:'other',note:'<bad>'}
}))it('rejects '+title+' before committing anything',async()=>{
  await db.exec('savepoint original');
  await expect(submit(cmd)).rejects.toThrow();
  await db.exec('rollback to original');
  expect(await row('select * from private.adventure_turn_mail')).toBeUndefined();
  expect(await row('select * from walks')).toBeUndefined();
});
it('keeps spells, armed events, manual outcomes and older clients on the existing queue',async()=>{
  for(const [command,sql,extra] of [
    [{kind:'select',key:'spell_cast'},'select 1',{}],
    [move,`insert into combat_log(combat_id,event_type,details) values ('${fight}','gm_hex_trigger','{"trigger_status":"armed"}')`,{}],
    [move,'select 1',{server:false}],
    [{kind:'end'},`update combatants set status='dead' where side='enemies'; update combat_instances set initiative='{"status":"resolved","order":["${other}","${player}"]}'`,{}]
  ]){
    await db.exec('savepoint original;'+sql);
    const result=await submit(command,player,extra);
    expect(result.committed).toBeUndefined();
    expect((await call('watch',{},sl)).ticket).toBe(result.ticket);
    await db.exec('rollback to original');
  }
});
it('rejects a second write for a stale version, non-owners, blocked cells and paused games',async()=>{
  const {version}=await call('state');
  for(const query of [`update characters set owner_id='${other}'`,"update game_sessions set status='paused'",
    `insert into combat_hexes values ('${fight}',4,5,'blocked','wall')`,"insert into combatants(id,combat_id,campaign_id,q,r,status,state) select gen_random_uuid(),combat_id,campaign_id,4,5,'active','{}' from combatants where name_snapshot='B'",
    'update combat_instances set round_number=round_number+1']){
    await db.exec('savepoint original;'+query);
    await expect(call('send',{actor:player,server:true,version,command:move})).rejects.toThrow();
    await db.exec('rollback to original');
  }
});
it('saves place checkpoints outside the public settings on movement and handoff',async()=>{
  await db.exec(`update combat_instances set settings=settings||'{"place_revision":1}'`);
  expect((await submit(move)).committed).toBe(true);
  expect((await submit({kind:'end'})).committed).toBe(true);
  const {snapshots}=await row('select snapshots from private.place_undo');
  expect(snapshots.turn_undo_last.combatants[0].q).toBe(3);
  expect(snapshots.turn_undo_current.combatants[0].q).toBe(5);
  const {settings}=await row('select settings from combat_instances');
  expect(settings).not.toHaveProperty('turn_undo_current');
  expect(settings).not.toHaveProperty('turn_undo_last');
});
it('refuses replay, forged identity and a player trying to read the GM receipt',async()=>{
  const {version}=await call('state');
  const order={actor:player,version,command:move,server:true};
  expect((await call('send',order)).committed).toBe(true);
  for(const [op,args,uid] of [['send',order,player],['send',{...order,version:(await call('state',{},other)).version},other],['watch',{},player]]){
    await db.exec('savepoint original');
    await expect(call(op,args,uid)).rejects.toThrow();
    await db.exec('rollback to original');
  }
  expect((await db.query('select * from walks')).rows).toEqual([{steps:2}]);
});
