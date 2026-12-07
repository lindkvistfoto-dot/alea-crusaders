import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const db=new PGlite(),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const cutout='hermes/battle-pose-cutout/'+id(9)+'/'+('a'.repeat(64))+'.webp';
const migrations=readFileSync(new URL('../supabase/migrations/20261207164500_adventure_eldsalamander_map_pose.sql',import.meta.url),'utf8');

beforeAll(async()=>{
 await db.exec(`
 create role authenticated; create role anon;
 create schema private;
 create function private.is_campaign_member(c uuid) returns boolean language sql as
  'select c = nullif(current_setting(''fixture.member'',true),'''')::uuid';
 create function private.is_campaign_gm(c uuid) returns boolean language sql as
  'select c = nullif(current_setting(''fixture.gm'',true),'''')::uuid';
 create function private.is_admin() returns boolean language sql as 'select false';
 create function private.adventure_figure_discovered(uuid,uuid,integer,integer) returns boolean language sql as 'select \$3=1';
 create table public.combat_instances(id uuid,campaign_id uuid,session_id uuid,map_id uuid,status text,settings jsonb,round_number int);
 create table public.game_sessions(id uuid,campaign_id uuid,status text);
 create table public.campaign_maps(id uuid,campaign_id uuid,player_visible boolean,fully_revealed boolean);
 create table public.combatants(id uuid,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,state jsonb,status text,current_kp int,visible_to_players bool,q int,r int);
 create table public.campaign_npcs(id uuid,campaign_id uuid,npc_key text,player_visible bool,image_path text);
 create table public.combatant_battle_poses(id uuid,combatant_id uuid,combatant_type text,pose_key text,publication_status text,is_active bool,image_path text);
 insert into public.combat_instances values ('${id(4)}','${id(1)}','${id(2)}','${id(3)}','active',
  '{"origin":"adventure","position_scope":"battle"}',1);
 insert into public.game_sessions values ('${id(2)}','${id(1)}','active');
 insert into public.campaign_maps values ('${id(3)}','${id(1)}',true,true);
 insert into public.campaign_npcs values ('${id(5)}','${id(1)}','eldsalamander_frammanad',false,'private/portrait.webp');
 insert into public.combatant_battle_poses values ('${id(9)}','${id(5)}','campaign-npc','standard','published',true,'${cutout}');
 insert into public.combatants values ('${id(6)}','${id(4)}','${id(1)}','npc','${id(5)}','summon:source',
   '{"summon_template_key":"eldsalamander_frammanad","summoning_action_id":"source","in_reserve":false}',
   'active',7,true,1,1);
 insert into public.combatants select '${id(7)}',combat_id,campaign_id,source_type,source_id,source_instance_key,state,
   'active',7,false,1,1 from public.combatants;
 insert into public.combatants select '${id(8)}',combat_id,campaign_id,source_type,source_id,source_instance_key,state,
   'removed',7,true,1,1 from public.combatants where id='${id(6)}';
 `);
 await db.exec(migrations);
});
afterAll(()=>db.close());
async function read({member='',gm='',role='authenticated',fight=id(4)}={}){
 await db.exec(`set role ${role}; set fixture.member='${member}'; set fixture.gm='${gm}';`);
 try{return (await db.query('select * from public.read_adventure_eldsalamander_poses($1)',[fight])).rows;}
 finally{await db.exec('reset role');}
}
const projection={combatant_id:id(6),image_path:cutout};
describe('placed Eldsalamander cutout',()=>{
 it('exposes only the exact HERMES cutout to members and repeats across round changes',async()=>{
  expect(await read({member:id(1)})).toEqual([projection]);
  await db.exec('update public.combat_instances set round_number=2');
  expect(await read({member:id(1)})).toEqual([projection]);
  expect(await read({gm:id(1)})).toEqual([projection,{...projection,combatant_id:id(7)}]);
  expect((await db.query('select player_visible,image_path from public.campaign_npcs')).rows)
   .toEqual([{player_visible:false,image_path:'private/portrait.webp'}]);
 });
 it('rejects anonymous, unrelated accounts and mismatched encounters',async()=>{
  await expect(read({role:'anon',member:id(1)})).rejects.toThrow(/permission denied/);
  expect(await read({member:id(10)})).toEqual([]);
  expect(await read({member:id(1),fight:id(10)})).toEqual([]);
 });
 it('matches the map disclosure rules and ignores an unpublished cutout',async()=>{
  await db.exec('update public.campaign_maps set fully_revealed=false');
  expect(await read({member:id(1)})).toEqual([]);
  await db.exec(`update public.combat_instances set settings='{"origin":"adventure"}'; update public.combatants set q=2 where id='${id(6)}'`);
  expect(await read({member:id(1)})).toEqual([]);
  await db.exec(`update public.combatants set q=1 where id='${id(6)}'`);
  expect(await read({member:id(1)})).toEqual([projection]);
  await db.exec("update public.combatant_battle_poses set publication_status='draft'");
  expect(await read({member:id(1)})).toEqual([]);
 });
 it('renders a transparent independent HERMES cutout without trusting an arbitrary URL',()=>{
  const context={SUPABASE_URL:'https://example.supabase.co'};
  runInNewContext(readFileSync(new URL('../features/combat/paper-doll-map.js',import.meta.url),'utf8'),context);
  const render=context.aleaCombatPaperDollMap.renderEncounterSummon;
  expect(render(cutout,84)).toContain('data-summon-pose');
  expect(render(cutout,84)).toContain('/alea-hermes-public/'+cutout);
  expect(render('https://different.example/a.webp',84)).toBe('');
 });
});
