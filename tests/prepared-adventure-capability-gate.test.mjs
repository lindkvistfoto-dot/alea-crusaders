import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';

const campaign='11111111-1111-1111-1111-111111111111';
const other='22222222-2222-2222-2222-222222222222';
const member='33333333-3333-3333-3333-333333333333';
const gm='44444444-4444-4444-4444-444444444444';
const outsider='55555555-5555-5555-5555-555555555555';
const sql=readFileSync(new URL('../supabase/migrations/20261208061100_prepared_adventure_capability.sql',import.meta.url),'utf8');

it('requires both signed-in membership and all version-one preconditions; anon cannot execute',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
  create role anon;create role authenticated;create role service_role;
  create table campaigns(id uuid primary key);create view adventure_player_encounters as select 1;grant select on adventure_player_encounters to authenticated;
  insert into campaigns values ('${campaign}'),('${other}');
  create schema private;create schema auth;
  create function auth.uid() returns uuid language sql stable as
   $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
  create function private.is_campaign_member(c uuid) returns boolean language sql stable as
   $$ select c='${campaign}' and auth.uid()='${member}' $$;
  create function private.is_campaign_gm(c uuid) returns boolean language sql stable as
   $$ select c='${campaign}' and auth.uid()='${gm}' $$;
  create function private.is_admin() returns boolean language sql stable as 'select false';
  `);
  await db.exec(sql);
  const read=async(c=campaign)=>(await db.query('select public.read_prepared_adventure_capability($1) as gate',[c])).rows[0].gate;
  const role=id=>db.exec("reset role; set role authenticated; set test.uid='"+id+"';");
  await db.exec('set role anon');
  await expect(read()).rejects.toThrow(/permission denied/);
  await role(member);
  expect(await read()).toBeNull();
  await db.exec(`reset role;
  create function public.read_adventure_hex(uuid,uuid,boolean) returns int language sql as 'select 1';
  create function public.read_adventure_battle_preparation_for_map(uuid,uuid,uuid) returns int language sql as 'select 1';
  create function public.play_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb) returns int language sql as 'select 1';
  create function public.command_adventure_hex(uuid,uuid,integer,text,jsonb) returns int language sql as 'select 1';
  create function public.save_adventure_battle_preparation_for_map(uuid,uuid,uuid,integer,jsonb) returns int language sql as 'select 1';
  create function public.set_adventure_encounter_paused(uuid,boolean) returns int language sql as 'select 1';
  create function public.combat_finish_and_recover(uuid,boolean,integer) returns int language sql as 'select 1';
  create function public.prepared_adventure_raster_plan(uuid,uuid) returns int language sql as 'select 1';
  create function public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb) returns int language sql as 'select 1';`);
  await db.exec('revoke execute on function public.prepared_adventure_raster_plan(uuid,uuid) from public; grant execute on function public.prepared_adventure_raster_plan(uuid,uuid) to service_role');
  await role(member);expect(await read()).toBeNull();
  await expect(db.exec(`insert into private.prepared_adventure_campaigns(campaign_id) values ('${campaign}')`)).rejects.toThrow(/permission denied/);
  await db.exec(`reset role; insert into private.prepared_adventure_campaigns(campaign_id) values ('${campaign}')`);
  for(const id of [member,gm]){
   await role(id);expect(await read()).toEqual({version:1,campaign_id:campaign,prepared_raster:true});
   expect(await read(other)).toBeNull();
  }
  await role(outsider);expect(await read()).toBeNull();
  await role('');expect(await read()).toBeNull();
  await db.exec('reset role; grant execute on function public.prepared_adventure_raster_plan(uuid,uuid) to authenticated');
  await role(member);expect(await read()).toBeNull();
  await db.exec('reset role; revoke execute on function public.prepared_adventure_raster_plan(uuid,uuid) from authenticated; drop function public.combat_finish_and_recover(uuid,boolean,integer)');
  await role(gm);expect(await read()).toBeNull();
 }finally{await db.close()}
},15000);
