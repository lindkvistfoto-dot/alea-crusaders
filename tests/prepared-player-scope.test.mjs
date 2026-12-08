import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
it('pins the ordered release and the protected map service',()=>{
 const entries=read('ops/ares/SHA256SUMS').toString().trim().split('\n').map(l=>l.split(/\s+/));
 const files=entries.map(e=>e[1]);
 expect(files).toHaveLength(21);
 expect(files.slice(0,18)).toEqual(files.filter(f=>f.endsWith('.sql')).sort());
 expect(new Set(files).size).toBe(files.length);
 for(const [hash,file] of entries)expect(createHash('sha256').update(read(file)).digest('hex'),file).toBe(hash);
});

it('keeps hidden actors, undo, actions and final reports private even for a member with the adventure header',async()=>{
 const db=new PGlite();
 const [c,m,s,b,old,hero,hidden,gm,player,guest]=Array.from({length:10},()=>randomUUID());
 const role=id=>db.exec("reset role;set role authenticated;set test.uid='"+id+"'");
 const rows=async table=>(await db.query('select * from '+table)).rows;
 try{
  await db.exec(`
   create role authenticated;create role anon;create schema auth;create schema private;
   create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
   create function private.is_admin() returns boolean language sql as 'select false';
   create function private.is_campaign_member(uuid) returns boolean language sql stable as $$
     select $1='${c}' and auth.uid() in ('${player}','${gm}') $$;
   create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$
     select $1='${c}' and auth.uid()='${gm}' $$;
   create table campaign_maps(id uuid,campaign_id uuid,name text,player_visible boolean,fully_revealed boolean);
   create table game_sessions(id uuid,campaign_id uuid,status text);
   create table combat_instances(id uuid,campaign_id uuid,session_id uuid,map_id uuid,status text,phase text,round_number int,
     updated_at timestamptz,active_actor_id uuid,active_responder_id uuid,settings jsonb);
   create table combatants(id uuid,campaign_id uuid,combat_id uuid,visible_to_players boolean);
   create table combat_log(campaign_id uuid,combat_id uuid,actor_id uuid,target_id uuid);
   create table combat_actions(campaign_id uuid,combat_id uuid,combatant_id uuid,target_combatant_id uuid);
   insert into campaign_maps values ('${m}','${c}','Prov',true,true);
   insert into game_sessions values ('${s}','${c}','active');
   insert into combat_instances values ('${b}','${c}','${s}','${m}','active','movement',1,now(),'${hero}','${hidden}',
    '{"origin":"adventure","position_scope":"battle","turn_undo_current":{"q":12},"end_summary":{"secret":true}}'),
    ('${old}','${c}',null,null,'active','movement',4,now(),null,null,'{}');
   insert into combatants values ('${hero}','${c}','${b}',true),('${hidden}','${c}','${b}',false);
   insert into combat_log values ('${c}','${b}','${hero}',null),('${c}','${b}','${hero}','${hidden}');
   insert into combat_actions values ('${c}','${b}','${hidden}','${hero}');
   grant usage on schema auth,private to authenticated;
   grant select on combat_instances,combatants,combat_log,combat_actions to authenticated;
   set request.headers='{"x-client-info":"alea-adventure-combat"}';
  `);
  for(const t of ['combat_instances','combatants','combat_log','combat_actions']){
   await db.exec('alter table '+t+' enable row level security; create policy member on '+t+' for select to authenticated using (private.is_campaign_member(campaign_id))');
  }
  await db.exec(read('supabase/migrations/20261208061000_adventure_player_scope.sql').toString());
  await role(player);
  expect((await rows('combat_instances')).map(x=>x.id)).toEqual([old]);
  expect((await rows('combatants')).map(x=>x.id)).toEqual([hero]);
  expect(await rows('combat_log')).toHaveLength(1);
  expect(await rows('combat_actions')).toEqual([]);
  const visible=await rows('adventure_player_encounters');
  expect(visible).toHaveLength(1);
  expect(visible[0]).toMatchObject({id:b,active_actor_id:hero,active_responder_id:null});
  expect(Object.keys(visible[0].settings).sort()).toEqual(['hex_scale','opening_initiative','origin','position_scope','rows']);
  await role(guest);expect(await rows('adventure_player_encounters')).toEqual([]);
  await role(gm);expect(await rows('combatants')).toHaveLength(2);expect(await rows('combat_instances')).toHaveLength(2);
  await db.exec("reset role;update campaign_maps set fully_revealed=false");
  await role(player);expect(await rows('adventure_player_encounters')).toEqual([]);
  await db.exec("reset role;update campaign_maps set fully_revealed=true;update combat_instances set status='completed' where id='"+b+"'");
  await role(player);expect(await rows('adventure_player_encounters')).toEqual([]);
  expect((await rows('combat_instances')).map(x=>x.id)).toEqual([old]);
 }finally{await db.close()}
},20000);
