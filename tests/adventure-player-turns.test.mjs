import {beforeAll,afterAll,beforeEach,it,expect} from 'vitest';
import {id,turnDatabase} from './fixtures/player-server.mjs';
let db;
const fight=id(1),player=id(2),gm=id(3),other=id(4),hero=id(5),pet=id(6),enemy=id(7);
beforeAll(async()=>{db=await turnDatabase();},30000);
afterAll(()=>db.close());
beforeEach(async()=>db.exec(`truncate private.adventure_turn_mail,combat_actions,private.adventure_summons,adventure_map_figures,adventure_hex_state,combat_log;
 delete from combatants where id not in ('${hero}','${pet}','${enemy}');
 delete from combat_instances where id<>'${fight}';
 update combatants set state=state-'summon_dismissed'-'summon_expired'-'summon_last_round',current_kp=10;

 update combat_instances set active_actor_id='${hero}',round_number=1,status='active',settings='{"origin":"adventure","position_scope":"battle"}';
 update characters set owner_id='${player}';
 update combatants set visible_to_players=(id<>'${enemy}'),q=1,status='active';`));
async function call(user,operation='state',args={}){
 await db.exec(`set role authenticated;set fixture.uid='${user}'`);
 try{return (await db.query('select public.adventure_player_turn($1,$2,$3) as data',[fight,operation,args])).rows[0].data;}
 finally{await db.exec('reset role');}
}
async function send(user,actor=hero,command={kind:'end'},version){
 return call(user,'send',{actor,command,version:version||(await call(user)).version});
}
it('scopes commands, receipts and GM privileges to authenticated participants',async()=>{
 expect((await call(player)).owned.sort()).toEqual([hero,pet]);
 expect((await call(other)).owned).toEqual([]);
 await expect(call(id(99))).rejects.toThrow();
 await expect(send(other)).rejects.toThrow();
 await expect(send(player,pet)).rejects.toThrow();
 await expect(send(player,hero,{kind:'attack',target:enemy})).rejects.toThrow();
 await expect(send(player,hero,{kind:'admin'})).rejects.toThrow();
 const receipt=await send(player);
 expect((await call(other)).ticket).toBeNull();
 await expect(call(player,'claim',receipt)).rejects.toThrow();
 await expect(call(player,'finish',receipt)).rejects.toThrow();
 await db.exec('set role authenticated');
 try{await expect(db.query('select * from private.adventure_turn_mail')).rejects.toThrow();}
 finally{await db.exec('reset role');}
});
it('claims once, rejects stale double taps and checks the board before acknowledging',async()=>{
 const {version}=await call(player),receipt=await send(player);
 await expect(send(player)).rejects.toThrow();
 expect(await call(gm,'watch')).toEqual(receipt);
 expect((await call(gm,'claim',receipt)).actor).toBe(hero);
 expect(await call(gm,'claim',receipt)).toEqual({});
 await db.exec(`update combat_instances set active_actor_id='${pet}'`);
 await call(gm,'finish',{...receipt,ok:true});
 expect((await call(player)).result).toBe('done');
 await expect(send(player,pet,{kind:'end'},version)).rejects.toThrow();
 expect((await call(gm,'claim',await send(player,pet))).actor).toBe(pet);
});
it('rechecks the actual caster owner, pauses, expiry, reserve and fog at claim or read',async()=>{
 const ticket=await send(player);
 await db.exec(`update characters set owner_id='${other}'`);
 expect(await call(gm,'claim',ticket)).toEqual({});
 expect((await call(other)).owned).toContain(pet);
 const next=await send(other);
 await db.exec("update private.adventure_turn_mail set expires=now()-interval '1 minute'");
 expect(await call(gm,'claim',next)).toEqual({});
 expect((await call(other)).result).toBe('expired');
 await db.exec(`update combatants set status='removed' where id='${pet}'`);
 expect((await call(other)).summons).toEqual([]);
 await db.exec(`update combat_instances set settings='{"origin":"adventure"}';update combatants set status='active',q=-1`);
 expect((await call(other)).summons).toEqual([]);
 await db.exec('update combatants set q=1');
 expect((await call(other)).summons).toEqual([pet]);
 await db.exec("update combat_instances set status='paused'");
 await expect(call(other)).rejects.toThrow();
});
it('allows only a linked defensive reaction outside the active turn',async()=>{
 const action=id(20);
 await db.exec(`update combatants set visible_to_players=true;
 update combat_instances set active_actor_id='${enemy}';
 insert into combat_actions(id,combat_id,campaign_id,combatant_id,target_combatant_id,action_type,status,round_number,player_visible,result) values ('${action}','${fight}','${fight}','${enemy}','${hero}','attack','resolved',1,true,'{"success":true}')`);
 await expect(send(player)).rejects.toThrow();
 await expect(send(player,pet,{kind:'pass',action})).rejects.toThrow();
 const ticket=await send(player,hero,{kind:'pass',action});
 expect((await call(gm,'claim',ticket)).actor).toBe(hero);
});
async function as(user,query,values=[]){
 await db.exec(`set role authenticated;set fixture.uid='${user}'`);
 try{return (await db.query(query,values)).rows[0]?.result;}
 finally{await db.exec('reset role');}
}
const companions=(user,op='list',params={})=>as(user,'select public.adventure_companions($1,$1,$2,$3) result',[fight,op,params]);
async function cast(){
 await db.exec(`
 insert into adventure_map_figures(id,character_id,campaign_id,map_id,session_id,player_visible,q,r)
 values ('${hero}','${hero}','${fight}','${fight}','${fight}',true,2,2);
 update combatants set current_kp=3,state=state||'{"summon_last_round":4,"summoner_name":"Lyra","summon_template_key":"sylf_frammanad"}' where id='${pet}';
 update combatants set state=jsonb_set(state,'{summoning_action_id}',to_jsonb('${id(22)}'::text)),source_instance_key='summon:${id(22)}' where id='${pet}';
 insert into combat_actions(id,combat_id,round_number,result) values ('${id(22)}','${fight}',1,'{"cast_round":1}');
 `);
}
it('keeps one wounded NPC across battle, exploration and the next shared fight, then consumes it',async()=>{
 await cast();
 await db.exec("update combat_instances set status='completed'");
 expect(await companions(player)).toMatchObject([{id:pet,owned:true,here:true,remaining:3}]);
 expect(await companions(other)).toMatchObject([{owned:false}]);
 await expect(companions(other,'advance',{rounds:1})).rejects.toThrow();
 await companions(gm,'advance',{rounds:1});
 const f=(await db.query('select * from adventure_map_figures where npc_id is not null')).rows[0];
 const move=user=>as(user,"select public.command_adventure_hex($1,$1,0,'move',$2) result",[fight,{id:pet,from:[f.q,f.r],path:[[f.q+1,f.r]]}]);
 await expect(move(other)).rejects.toThrow();
 expect(await move(player)).toEqual([{id:pet}]);
 await db.exec(`
 insert into combat_instances select '${id(30)}',campaign_id,map_id,session_id,'active','{"origin":"adventure"}','${id(31)}',1,phase,now() from combat_instances;
 insert into combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,state,status,visible_to_players,q,r)
 select '${id(31)}','${id(30)}',campaign_id,'npc',npc_id,id::text,'{}','active',true,q,r from adventure_map_figures where id='${pet}';
 `);
 expect((await db.query('select current_kp,state from combatants where id=$1',[id(31)])).rows[0]).toMatchObject({current_kp:3,state:{summon_last_round:2}});
 expect((await as(player,"select public.adventure_player_turn($1,'state') result",[id(30)])).owned).toEqual([id(31)]);
 await db.exec(`update combat_instances set round_number=3 where id='${id(30)}';
 update combat_instances set status='completed' where id='${id(30)}'`);
 expect(await companions(gm)).toEqual([]);
 expect((await db.query('select * from adventure_map_figures where npc_id is not null')).rows).toEqual([]);
});
it('brings the same individual into a separate battle before initiative, preserving KP and control',async()=>{
 await cast();
 await db.exec(`update combat_instances set status='completed';
 insert into combat_instances select '${id(40)}',campaign_id,map_id,session_id,'active',settings,'${id(41)}',1,phase,now() from combat_instances;
 insert into combatants(id,combat_id,campaign_id,source_type,source_id,state,status,visible_to_players,q,r)
 values ('${id(41)}','${id(40)}','${fight}','character','${hero}','{}','active',true,3,3)`);
 await as(gm,"select public.play_prepared_adventure_encounter($1,$1,$1,1,null,'[]',$2) result",[fight,{[id(41)]:11}]);
 const next=(await db.query("select * from combatants where combat_id=$1 and source_type='npc'",[id(40)])).rows[0];
 expect(next).toMatchObject({current_kp:3,state:{summon_bond:pet,summon_last_round:3}});
 expect((await as(player,"select public.adventure_player_turn($1,'state') result",[id(40)])).owned).toContain(next.id);
 await db.exec(`update combat_instances set status='completed' where id='${id(40)}'`);
 expect(await companions(player)).toMatchObject([{id:pet,owned:true,remaining:3}]);
});
it('keeps simultaneous instances of one template separate and never revives a dismissed one',async()=>{
 await cast();
 await db.exec(`insert into combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,state,status,visible_to_players,q,r,current_kp)
 select '${id(50)}',combat_id,campaign_id,source_type,source_id,'summon:${id(22)}:2',state,status,true,5,5,10 from combatants where id='${pet}';
 update combat_instances set status='completed'`);
 expect(await companions(player)).toHaveLength(2);
 await companions(gm,'dismiss',{id:pet});
 expect(await companions(player)).toMatchObject([{id:id(50),owned:true}]);
 await expect(companions(gm,'place',{id:pet,q:4,r:4})).rejects.toThrow();
 await companions(gm,'advance',{rounds:3});
 expect(await companions(player)).toEqual([]);
});
