import {it,expect} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {turnDatabase,id} from './fixtures/player-server.mjs';
const dir='supabase/migrations/';
const file=tail=>readFileSync(dir+readdirSync(dir).find(name=>name.endsWith(tail+'.sql')),'utf8');
const candidate=file('_live_encounter_sync');
const motion=file('_encounter_live_motion'),turns=file('_live_player_turns');
const part=(sql,a,b)=>sql.slice(sql.indexOf(a),sql.indexOf(b,sql.indexOf(a)));
it('guards active and paused games, scopes the snapshot and sends receipts only to the GM',async()=>{
 const db=await turnDatabase();
 const f=id(1),player=id(2),gm=id(3),hero=id(5),pet=id(6),hidden=id(7);
 const query=async(sql,params)=>(await db.query(sql,params)).rows;
 const one=async(sql,params)=>(await query(sql,params))[0];
 const board=async(known={},map=f)=>(await one('select encounter_board($1,$1,$1,$2,$3,$4) b',[f,map,[hero,hidden],known])).b;
 try{
  await db.exec(`
   alter table combat_instances add name text,add active_responder_id uuid;
   alter table combat_log add id bigserial,add target_id uuid,add created_at timestamptz;
   alter table combat_actions add sequence integer,add created_at timestamptz;
   create table combat_battlefield_objects(combat_id uuid,visible_to_players boolean,q int,r int);
   create table combatant_effects(combat_id uuid,combatant_id uuid,created_at timestamptz);
   create table combat_area_effects(combat_id uuid,created_at timestamptz);
   create view adventure_player_encounters as select * from combat_instances;
   create schema realtime;
   create table sent(payload jsonb,kind text,topic text,hidden bool);
   create function realtime.send(jsonb,text,text,bool) returns void language sql as $$insert into public.sent values($1,$2,$3,$4)$$;
   ${part(motion,'create table public.adventure_live_signals','alter table public.adventure_live_signals')}
   ${part(motion,'create table private.adventure_live_events','-- Check every segment')}
   ${part(motion,'create function private.adventure_live_actor','-- The GM can send')}
   ${part(motion,'create function public.read_adventure_live','-- Reuse the normal')}
   ${part(turns,'create or replace function private.adventure_push_cue','revoke all on function private.adventure_push_cue')}
   grant usage on schema auth to authenticated;
   grant select on all tables in schema public to authenticated;
   revoke select on combat_instances from authenticated;
  `);
  for(const status of ['active','paused']){
   await db.exec("update combat_instances set status='"+status+"'");
   await expect(db.transaction(t=>t.exec(candidate))).rejects.toThrow(/between encounters/);
  }
  await db.exec("update combat_instances set status='completed'");
  await db.transaction(t=>t.exec(candidate));
  expect(await one("select has_function_privilege('anon','public.encounter_sync(uuid,bigint,jsonb)','execute') as allowed")).toEqual({allowed:false});
  await db.exec(`
   create trigger send_turn after update of active_actor_id on combat_instances for each row execute function private.adventure_push_cue();
   set fixture.uid='${player}';
   update combat_instances set status='active',active_actor_id='${hero}',active_responder_id='${hidden}';
   update combatants set source_instance_key=id::text where id='${hidden}';
   insert into combat_log(combat_id,phase,target_id,details,player_visible)
     values('${f}','damage','${hero}','{"kp_before":8,"kp_after":7}',true),('${f}','damage','${hidden}','{}',true);
   insert into combat_battlefield_objects values('${f}',true,1,1),('${f}',false,2,2);
  `);
  const cues=await query("select payload->>'cueId' as key from sent where kind='cue'");
  expect(cues).toHaveLength(3);
  expect(cues[0].key).toMatch(/^[a-f0-9-]{36}$/);
  expect(new Set(cues.map(c=>c.key)).size).toBe(1);
  await db.exec('set role authenticated');
  const first=await board();
  expect(first.actors.map(x=>x.id).sort()).toEqual([hero,pet]);
  expect(first.fight.active_responder_id).toBeNull();
  expect(first.objects).toHaveLength(1);
  expect(first.changed).toHaveLength(1);
  expect((await board(first.tags)).changed).toEqual([]);
  expect(await board({},id(88))).toBeNull();
  const report={user:gm,connected:true,frames:[{key:cues[0].key,at:9},{key:'invalid',at:10}]};
  const sync=async()=>(await one('select encounter_sync($1,0,$2) as batch',[f,report])).batch;
  expect(await sync()).toMatchObject({accepted:true,turns:{owned:expect.arrayContaining([hero])}});
  await db.exec("set fixture.uid='"+id(99)+"'");
  expect(await board()).toBeNull();
  expect(await sync()).toBeNull();
  await db.exec('reset role');
  expect(await query("select * from sent where kind='receipt'")).toEqual([expect.objectContaining({
   topic:'alea-cues:'+f+':'+gm,hidden:true,payload:expect.objectContaining({user:player,frames:[report.frames[0]]})
  })]);
 }finally{await db.close();}
},30000);
