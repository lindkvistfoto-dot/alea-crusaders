import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {icarusDB,id} from './fixtures/icarus-db.mjs';

const sql=name=>readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
const f=id(1),a=id(2);
const wall=(l=340,r=474,extra={})=>({points:[[l,215],[r,215],[r,280],[l,280]],closed:true,movement:true,...extra});
const figures=sql('20261122212206_adventure_map_figures');
const ground=sql('20261124220311_adventure_living_hex');
const place=sql('20261209224500_place_map_setups');
const objects=sql('20261123233629_object_library_collections');
async function install(db){
 await db.exec(`
  alter table combatants add column visible_to_players boolean default true;
  alter table adventure_map_figures add column character_id uuid,add column npc_character_id uuid,add column npc_id uuid,add column monster_id uuid;
  create table characters(id uuid,campaign_id uuid,is_npc boolean);
  create table game_sessions(id uuid,campaign_id uuid,status text);
  insert into game_sessions values ('${f}','${f}','active');
  alter table campaign_map_objects add column id uuid default gen_random_uuid() primary key,
    add column campaign_id uuid, add column prepared_id uuid, add column layer_order int,
    add column locked boolean, add column player_visible boolean, add column max_bep int,add column current_bep int,
    add column light_blocking bool,add column shadow_casting bool,add column created_at timestamptz;
  ${objects.slice(objects.indexOf('create or replace function public.edit_living_map_object'))}
  ${figures.slice(figures.indexOf('create function private.validate_adventure_figure'),figures.indexOf('create trigger adventure_figure_add'))}
  ${ground.slice(ground.indexOf('create function private.adventure_check_path'),ground.indexOf('-- V1 clients'))}
  drop function private.place_cells(int,int,jsonb);
  do $install$ begin
  ${place.slice(place.indexOf('create function private.place_cells'),place.indexOf('-- Keep the existing, GM-only'))}
  end $install$;
  create table moves(data jsonb);
  create or replace function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$insert into public.moves values ($5)$$;
  ${sql('20261212135000_jordvag')}
 `);
}
it('Jordväg uses the locked movement RPC, including split moves, visibility and expiry',async()=>{
 const db=await icarusDB();
 const rows=async(text,args=[])=>(await db.query(text,args)).rows;
 const run=async text=>{await db.exec(text);};
 const configure=(geometry,more={})=>rows("update campaign_map_academy set configuration=$1",[JSON.stringify({geometry,...more})]);
 const move=async (q,budget,...path)=>(await rows("select move_adventure_combatant($1,$2,5,$3,$4) m",[a,q,budget,JSON.stringify(path.map(q=>({q,r:5}))) ]))[0].m;
 const preview=async()=>(await rows('select adventure_jordvag_edges($1) e',[a]))[0].e;
 const state=async()=>(await rows('select state from combatants where id=$1',[a]))[0].state.jordvag;
 const cast=()=>run("insert into combatant_effects select '"+f+"','"+a+"',id,'active',1,3,null,null from rule_effects where code='spell_jordvag'");
 try{
  await install(db);
  await configure([wall()]);
  await expect(move(3,8,4)).rejects.toThrow(/blockerad/);
  await expect(preview()).rejects.toThrow(/inte aktiv/);
  await cast();
  const resolve=q=>rows('select resolve_jordvag($1,$2,5)',[a,q]);
  expect((await preview()).edges).toContainEqual([3,5,4,5,true,false,true]);
  await move(3,8,4);
  expect(await state()).toMatchObject({inside:true,used:1,round:2});
  await move(4,7,5,6);
  expect(await state()).toMatchObject({inside:false,used:3});
  expect(await rows('select q,r from adventure_map_figures')).toEqual([{q:6,r:5}]);
  expect(await rows('select * from moves')).toHaveLength(0);
  await expect(move(6,5,5)).rejects.toThrow(/tre steg/);
  await move(6,5,7);
  expect(await rows('select * from moves')).toHaveLength(1);
  await run("update combat_instances set round_number=3");
  expect((await preview()).remaining).toBe(3);
  await move(7,4,6,5);
  expect(await state()).toMatchObject({inside:true,used:1,round:3});
  await expect(resolve(6)).rejects.toThrow(/inte aktuell/);
  await run("create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select false$$;set role authenticated");
  expect((await preview()).remaining).toBe(2);
  await run("reset role;create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select true$$;update combatant_effects set status='expired'");
  await expect(move(5,2,6)).rejects.toThrow(/SL avgör/);
  expect(await rows('select q from adventure_map_figures')).toEqual([{q:5}]);
  await run(`
   alter table combatants enable row level security;
   alter table adventure_map_figures enable row level security;
   grant select on combatants,adventure_map_figures to authenticated;
   create policy fixture on combatants for select using(true);
   create policy fixture on adventure_map_figures for select using(true);
   create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select false$$;
   set role authenticated;
  `);
  const seen=()=>rows('select id from combatants union all select id from adventure_map_figures');
  expect(await seen()).toHaveLength(2);
  await run(`reset role;create or replace function auth.uid() returns uuid language sql as $$select '${id(4)}'::uuid$$;set role authenticated;`);
  expect(await seen()).toHaveLength(0);
  await expect(preview()).rejects.toThrow(/Inte din tur/);
  await expect(resolve(6)).rejects.toThrow(/Endast SL/);
  await run("reset role;create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select true$$");
  await expect(resolve(4)).rejects.toThrow(/blockerad/);
  await run(`update private.place_maps set published='{"terrain":[{"q":6,"r":5,"movement_mode":"blocked"}]}'`);
  await expect(resolve(6)).rejects.toThrow(/blockerad/);
  await run(`update private.place_maps set published='{"terrain":[]}'`);
  await resolve(6);
  expect(await state()).toMatchObject({inside:false,used:1});
  expect(await rows('select q,current_kp,movement_remaining::int as left from combatants')).toEqual([{q:6,current_kp:12,left:2}]);
  expect(await rows('select q from adventure_map_figures')).toEqual([{q:6}]);
  await expect(resolve(7)).rejects.toThrow(/inte aktuell/);
 }finally{await db.close();}
},30000);

it('one exception wins on overlapping outlines, objects, snapshot walls and mask gaps',async()=>{
 const db=await icarusDB();
 const query=async(text,args=[])=>(await db.query(text,args)).rows;
 const config=(geometry,extra={})=>query('update campaign_map_academy set configuration=$1',[JSON.stringify({geometry,...extra})]);
 const move=(path=[4,5])=>query('select move_adventure_combatant($1,3,5,8,$2)',[a,JSON.stringify(path.map(q=>({q,r:5})))]);
 const edge=async()=> (await query('select adventure_jordvag_edges($1) e',[a]))[0].e.edges.find(([q,r,x,y])=>q===3&&r===5&&x===4&&y===5);
 const blocked=async()=>{expect(await edge()).toBeUndefined();await expect(move()).rejects.toThrow(/blockerad/);};
 try{
  await install(db);
  await db.exec(`insert into combatant_effects select '${f}','${a}',id,'active',1,3,null,null from rule_effects where code='spell_jordvag'`);
  const thin={movement:true,closed:false,points:[[340,210],[340,290]]};
  await config([wall(),{...thin,earthBlocked:true}]);await blocked();
  await config([thin]);expect(await edge()).toEqual([3,5,4,5,true,false,false]);
  await expect(move([4,3,4,3])).rejects.toThrow(/tre steg/);
  await config([wall()],{freeSight:{width:90,height:60,runs:[[0,1]]}});await blocked();
  // Only the pixels actually inside the closed polygon may replace missing floor.
  await config([wall()],{freeSight:{width:90,height:60,runs:[[0,2194],[2204,3196]]}});
  expect(await edge()).toEqual([3,5,4,5,true,false,true]);
  await config([]);
  await db.exec(`insert into arcane_object_definitions values ('${f}',.2,1);
   insert into campaign_map_objects(id,campaign_id,map_id,x,y,rotation,scale_factor,object_definition_id,live,movement_blocking,layer_order)
   values ('${a}','${f}','${f}',340,250,15,1,'${f}',false,true,1)`);
  expect(await edge()).toEqual([3,5,4,5,true,false,false]);
  await db.exec(`select edit_living_map_object('${f}',false,'edit','${a}','{"earth_blocked":true}')`);
  await blocked();
  await db.exec(`select edit_living_map_object('${f}',false,'duplicate','${a}','{"new_id":"${id(9)}"}');
   select edit_living_map_object('${f}',true,'edit','${a}','{}')`);
  expect(await query('select count(*)::int n from campaign_map_objects where live and earth_blocked')).toEqual([{n:2}]);
  await blocked();
  await db.exec(`delete from campaign_map_objects;
   insert into combat_hexes values ('${f}',4,5,'blocked','');
   update private.place_maps set published='{"terrain":[{"q":4,"r":5,"movement_mode":"blocked","notes":"mur"}]}'`);
  await blocked();
  await db.exec("update combat_hexes set notes='mur järn'");await blocked();
  await db.exec("update combat_hexes set notes='mur'");
  expect(await edge()).toEqual([3,5,4,5,true,false,true]);
  await db.exec(`insert into combat_battlefield_objects values ('${f}',4,5,'{}',0,'[{"q":0,"r":0}]')`);
  await expect(move()).rejects.toThrow(/blockerad/);
  await db.exec("delete from combat_battlefield_objects");
  // The actual Stenvägg rule also applies on an otherwise traversable stone wall.
  await db.exec(`${sql('20261212153000_stenvagg')}
    insert into combat_area_effects select '${f}',id,'active',1,3,4,5,0 from rule_effects where code='area_stenvagg'`);
  await expect(move()).rejects.toThrow(/blockerad/);
  await db.exec("update combat_area_effects set status='removed'");
  await db.exec(`insert into combatants (id,combat_id,q,r,state,status) values ('${id(8)}','${f}',4,5,'{}','active')`);
  await expect(move()).rejects.toThrow(/blockerad/);
  await db.exec(`delete from combatants where id='${id(8)}';
    update combatants set state='{"footprint":{"shape":"line2","facing":1}}';
    insert into combat_hexes values ('${f}',4,6,'blocked','')`);
  await expect(move()).rejects.toThrow(/blockerad/);
  await db.exec("update combatants set state='{}'");
  await expect(move([5])).rejects.toThrow(/Ogiltigt steg/);
  await move();
  expect((await query('select state from combatants'))[0].state.jordvag).toMatchObject({used:2,inside:false});
 }finally{await db.close();}
},30000);
