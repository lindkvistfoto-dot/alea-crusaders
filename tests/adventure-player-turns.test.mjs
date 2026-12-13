import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {beforeAll,afterAll,beforeEach,it,expect} from 'vitest';
const sql=name=>readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const db=new PGlite(),fight=id(1),player=id(2),gm=id(3),other=id(4),hero=id(5),pet=id(6),enemy=id(7);
beforeAll(async()=>{
 await db.exec(`
 create role authenticated;create role anon;
 create schema private;grant usage on schema private to authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select current_setting('fixture.uid')::uuid$$;
 create function private.is_admin() returns boolean language sql as 'select false';
 create table campaign_members(campaign_id uuid,user_id uuid,role text);
 create function private.is_campaign_member(uuid) returns boolean language sql as $$select exists(select from public.campaign_members where campaign_id=$1 and user_id=auth.uid())$$;
 create function private.is_campaign_gm(uuid) returns boolean language sql as $$select exists(select from public.campaign_members where campaign_id=$1 and user_id=auth.uid() and role='gm')$$;
 create function private.adventure_figure_discovered(uuid,uuid,int,int) returns boolean language sql as 'select $3>0';
 create function private.adventure_trail_visible(uuid,uuid,jsonb) returns boolean language sql as 'select true';
 create table campaign_maps(id uuid,campaign_id uuid,player_visible bool,fully_revealed bool);
 create table game_sessions(id uuid,campaign_id uuid,status text);
 create table characters(id uuid primary key,campaign_id uuid,owner_id uuid,is_npc bool);
 create table combat_instances(id uuid primary key,campaign_id uuid,map_id uuid,session_id uuid,status text,settings jsonb,active_actor_id uuid,round_number int,phase text,updated_at timestamptz);
 create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,state jsonb,status text,visible_to_players bool,q int,r int,current_kp int default 10);
 create table campaign_npcs(id uuid,campaign_id uuid,npc_key text);
 create table combatant_battle_poses(id uuid,combatant_id uuid,combatant_type text,pose_key text,publication_status text,is_active bool,image_path text);
 create table combat_actions(id uuid,combat_id uuid,campaign_id uuid,combatant_id uuid,target_combatant_id uuid,action_type text,status text,round_number int,player_visible bool,result jsonb);
 create table adventure_map_figures(id uuid,campaign_id uuid,map_id uuid,session_id uuid,player_visible bool,q int,r int);
 insert into campaign_members values ('${fight}','${player}','player'),('${fight}','${other}','player'),('${fight}','${gm}','gm');
 insert into characters values ('${hero}','${fight}','${player}',false);
 insert into game_sessions values ('${fight}','${fight}','active');
 insert into campaign_maps values ('${fight}','${fight}',true,true);
 insert into combat_instances values ('${fight}','${fight}','${fight}','${fight}','active','{"origin":"adventure","position_scope":"battle"}','${hero}',1,'movement',now());
 insert into combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,state,status,visible_to_players,q,r) values
 ('${hero}','${fight}','${fight}','character','${hero}','${hero}','{}','active',true,1,1),
 ('${pet}','${fight}','${fight}','npc','${id(9)}','summon:cast:2','{"summoner_id":"${hero}","summon_controller":"summoner","summoning_action_id":"cast"}','active',true,2,1),
 ('${enemy}','${fight}','${fight}','monster',null,null,'{}','active',false,3,1);
 `);
 const live=sql('20261208203000_encounter_live_motion');
 await db.exec(live.slice(live.indexOf('create function private.adventure_live_access'),live.indexOf('create policy read_active_motion')));
 await db.exec(`
 create table campaigns(id uuid primary key);insert into campaigns values ('${fight}');
 create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
 insert into campaign_map_settings values ('${fight}','${fight}');
 create table adventure_hex_state(campaign_id uuid,map_id uuid,session_id uuid,round_no int default 0,
   paused_round int default 0,epoch int default 0,spent jsonb default '{}',trails jsonb default '{}',unique(map_id,session_id));
 create table combat_hexes(combat_id uuid,q int,r int,movement_mode text);
 create table combat_log(combat_id uuid,campaign_id uuid,round_number int,phase text,actor_id uuid,event_type text,message text,details jsonb,player_visible bool);
 alter table adventure_map_figures add primary key(id),add character_id uuid,add npc_id uuid,add name text,add race text,add gender text,add unique(session_id,map_id,q,r);
 alter table combatants add name_snapshot text default 'Sylf',add side text default 'heroes',add max_kp int default 10,add current_psy int default 4,
   add max_psy int default 5,add movement_max int default 8,add movement_remaining int default 2,add controller_user_id uuid,add flying bool default false,add sort_order int default 1;
 alter table combat_actions add source_data jsonb default '{}';
 insert into campaign_npcs values ('${id(9)}','${fight}','sylf_frammanad');
 create function private.adventure_check_path(campaign_maps,adventure_map_figures,jsonb) returns void language sql as 'select null::void';
 create function private.adventure_move_max(adventure_map_figures) returns integer language sql as 'select 8';
 create function public.open_prepared_adventure_encounter(uuid,uuid,uuid,int,uuid,jsonb) returns uuid language sql as $$select '${id(40)}'::uuid$$;
 create function public.roll_prepared_adventure_opening_initiative(uuid,jsonb) returns void language plpgsql as $$
 begin if (select count(*) from jsonb_object_keys($2))<>2 then raise exception 'missing initiative';end if;end $$;
 `);
 await db.exec(sql('20261209051612_adventure_player_turns'));
 // Load the actual footprint and placement routines touched by the light migration.
 const baseline=sql('20261030091654_development_schema_baseline');
 const places=sql('20261209224500_place_map_setups');
 const routine=(source,start,end)=>{const i=source.indexOf(start);return source.slice(i,source.indexOf(end,i)+end.length)};
 await db.exec(`alter table adventure_map_figures add footprint jsonb;
   alter function private.adventure_check_path(campaign_maps,adventure_map_figures,jsonb) rename to place_check_ground;
   create table private.place_maps(map_id uuid,enabled boolean,published jsonb);
 `+['cells','shape'].map(n=>routine(baseline,'CREATE OR REPLACE FUNCTION "public"."alea_footprint_'+n+'"','$$;')).join('\n')+
 routine(places,'create function private.place_cells','$fn$;')+
 ['or replace function private.adventure_check_path','function private.place_position_guard','function private.place_errors'].map(n=>routine(places,'create '+n+'(','$fn$;')).join('\n'));
 await db.exec(sql('20261210224000_salamander_light'));
 await db.exec(sql('20261213192500_elemental_cast_round'));
},30000);
afterAll(()=>db.close());
beforeEach(async()=>db.exec(`truncate private.adventure_turn_mail,combat_actions,private.adventure_summons,adventure_map_figures,adventure_hex_state,combat_log;
 delete from combatants where id not in ('${hero}','${pet}','${enemy}');
 delete from combat_instances where id<>'${fight}';
 update combatants set state=state-'summon_dismissed'-'summon_expired'-'summon_last_round'-'summon_first_round',current_kp=10;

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

it('matches all six footprint rotations in SQL and the client',async()=>{
 const env={};runInNewContext(readFileSync(new URL('../features/combat/footprint.js',import.meta.url),'utf8'),env);
 for(const shape of ['triangle3','diamond4'])for(let facing=0;facing<6;facing++){
  const actor={q:1,r:2,state:{footprint:{shape,facing}}};
  const cells=env.combatFootprintCells(actor);
  expect(cells).toHaveLength(shape==='triangle3'?3:4);
  expect(new Set(cells.map(c=>c.r)).size).toBeGreaterThan(1);
  expect((await db.query("select * from alea_footprint_cells(1,2,alea_footprint_shape($1,''),$2)",[JSON.stringify(actor.state),facing])).rows).toEqual(cells);
 }
});
it('carries fire grade and facing into exploration under the existing visibility and lifetime rules',async()=>{
 await cast();
 await db.exec(`update campaign_npcs set npc_key='eldsalamander_frammanad';
 update combatants set state=state||'{"effect_grade":4,"summon_template_key":"eldsalamander_frammanad","footprint":{"shape":"diamond4","facing":2}}' where id='${pet}';
 update combat_instances set status='completed';`);
 expect(await companions(player)).toMatchObject([{grade:4,owned:true,template:'eldsalamander_frammanad'}]);
 expect((await db.query('select footprint from adventure_map_figures where id=$1',[pet])).rows[0].footprint).toEqual({shape:'diamond4',facing:2});
 await db.exec(`update adventure_map_figures set player_visible=false where id='${pet}'`);
 expect(await companions(player)).toEqual([]);
 expect(await companions(gm)).toMatchObject([{grade:4}]);
 await companions(gm,'advance',{rounds:4});
 expect(await companions(gm)).toEqual([]);
});

it('counts the unfinished casting round once when returning to exploration',async()=>{
 await cast();
 await db.exec(`update combatants set state=state||'{"summon_first_round":1}' where id='${pet}';
  update combat_instances set status='completed'`);
 expect(await companions(player)).toMatchObject([{id:pet,remaining:4}]);
});
it('expires S=1 before the next initiative, only once',async()=>{
 await cast();
 await db.exec(`update combatants set state=state||'{"summon_first_round":1,"summon_last_round":1}' where id='${pet}';
  update combat_instances set round_number=2;
  update combat_instances set round_number=3`);
 expect((await db.query('select status,state from combatants where id=$1',[pet])).rows[0])
   .toMatchObject({status:'removed',state:{summon_expired:true}});
 expect((await db.query("select * from combat_log where event_type='summon_expired'")).rows).toHaveLength(1);
});

for(const [scenario,description] of [
 ['journey','plays two rounds through the GM runtime and PostgreSQL, including a player-controlled summon'],
 ['compare','preserves initiative, logs and movement with 3 instead of 18 writes and rejects stale or invalid rolls']
])it(description,async()=>{
 const {prepareRounds}=await import('./fixtures/dev-round-journey.mjs');
 await db.exec('begin');
 try{const tests=await prepareRounds({db,sql,id,fight,hero,gm,player,other,pet,enemy,call});await tests[scenario]()}
 finally{await db.exec('rollback')}
},20000);
