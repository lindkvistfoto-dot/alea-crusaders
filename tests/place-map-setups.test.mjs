import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {it,expect,vi} from 'vitest';
import {adventureGrid,adventureRoute,hexCenter} from '../features/map/adventure-hex-prepared.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const release=read('supabase/migrations/20261215052000_live_place_battles.sql');
const sql=release.slice(release.indexOf('-- Opt in one map'));
const shared=read('supabase/migrations/20261214115747_live_shared_vitals_initiative.sql');
const vitals=shared.slice(0,shared.indexOf('create or replace function public.play_prepared'))+'end $install$;';
// Existing LIVE footprint function, including four-cell elementals.
const footprint=`CREATE OR REPLACE FUNCTION public.alea_footprint_cells(p_q integer, p_r integer, p_shape text, p_facing integer DEFAULT 0)
 RETURNS TABLE(q integer, r integer)
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare v_dx integer;v_dr integer;v_next integer;v_turn integer;v_dir integer;
begin
 if p_shape not in ('single','line2','triangle3','diamond4','line3','giant7') then
  raise exception 'Unknown footprint shape';
 end if;
 v_dir:=mod(mod(coalesce(p_facing,0),6)+6,6);
 for v_dx,v_dr in
  select offsets.dx,offsets.dr from (
   values (0,0, 'single'),(0,0,'line2'),(1,0,'line2'),
    (0,0,'diamond4'),(1,0,'diamond4'),(0,1,'diamond4'),(1,1,'diamond4'),
    (0,0,'triangle3'),(1,0,'triangle3'),(0,1,'triangle3'),
    (0,0,'line3'),(1,0,'line3'),(2,0,'line3'),
    (0,0,'giant7'),(1,0,'giant7'),(0,1,'giant7'),
    (-1,1,'giant7'),(-1,0,'giant7'),(0,-1,'giant7'),(1,-1,'giant7')
  ) as offsets(dx,dr,shape)
  where offsets.shape=p_shape
 loop
  for v_turn in 1..v_dir loop
   v_next:=-v_dr;v_dr:=v_dx+v_dr;v_dx:=v_next;
  end loop;
  q:=p_q+v_dx;r:=p_r+v_dr;return next;
 end loop;
end $function$
;`;
const uid=()=>crypto.randomUUID();

it('keeps independent living figures across meetings and fights with the old scene tables unavailable',async()=>{
 const db=new PGlite(),c=uid(),m=uid(),l=uid(),s=uid(),next=uid(),monster=uid();
 const query=async(q,args=[])=>(await db.query(q,args)).rows;
 const one=async(q,args=[])=>Object.values((await query(q,args))[0])[0];
 const edit=(op,data={})=>one('select place_map_editor($1,$2,$3,$4)',[c,m,op,JSON.stringify(data)]);
 const play=(session,revision,actors)=>one('select play_place_encounter($1,$2,$3,$4,$5)',
  [m,session,revision,JSON.stringify(actors),JSON.stringify({order:[actors[0].id]})]);
 try{
  // Only dependencies external to the migration are fixtures. Load the real
  // shared vital triggers and the same footprint calculation as production.
  await db.exec(`
   create role authenticated;create role anon;create schema auth;create schema private;
   create publication supabase_realtime;
   create function auth.uid() returns uuid language sql as 'select null::uuid';
   create function private.is_campaign_gm(uuid) returns boolean language sql as 'select current_setting(''test.gm'')=''yes''';
   create function private.is_admin() returns boolean language sql as 'select false';
   create function private.adventure_board_changed() returns trigger language plpgsql as 'begin return null;end';
   create function private.lock_adventure_encounter_slot(uuid) returns void language sql as 'select null::void';
   create function private.adventure_figure_discovered(uuid,uuid,int,int) returns boolean language sql as 'select true';
   create table campaign_maps(id uuid primary key,campaign_id uuid,name text,height int,pixels_per_meter numeric,fully_revealed boolean default false,unique(id,campaign_id));
   create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
   create table campaign_map_academy(map_id uuid,configuration jsonb);
   create table campaign_locations(id uuid,campaign_id uuid);
   create table game_sessions(id uuid,campaign_id uuid,status text);
   create table characters(id uuid primary key,campaign_id uuid,name text,owner_id uuid,is_npc boolean,data jsonb);
   create table campaign_monsters(id uuid,campaign_id uuid,name text,active boolean);
   create table campaign_npcs(like campaign_monsters);
   create table adventure_map_figures(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,name text,q int,r int,
     player_visible boolean,character_id uuid,npc_character_id uuid,npc_id uuid,monster_id uuid);
   create table combat_instances(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,name text,status text,round_number int,
     phase text,initiative jsonb,settings jsonb,started_by uuid,started_at timestamptz,active_actor_id uuid,completed_at timestamptz,created_at timestamptz);
   create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,
     name_snapshot text,side text,controller_user_id uuid,q int,r int,flying boolean,visible_to_players boolean,current_kp int,max_kp int,
     current_psy int,max_psy int,movement_max numeric,movement_remaining numeric,status text,state jsonb,sort_order int);
   create table combat_hexes(combat_id uuid,campaign_id uuid,q int,r int,movement_mode text,sight_mode text,movement_cost numeric,notes text);
   create table private.adventure_summons(id uuid);
   create table private.adventure_battle_preparations(map_id uuid,session_id uuid,campaign_id uuid,revision int,figures jsonb,background_shared boolean default false,background_encounter_id uuid);
   create table campaign_combat_scenes(id uuid,map_id uuid,campaign_id uuid,name text,location_id uuid);
   create table campaign_combat_scene_combatants(id uuid,scene_id uuid,campaign_id uuid,name text,source_type text,source_id uuid,start_q int,start_r int,
    visible_to_players boolean,state jsonb,sort_order int);
   create table campaign_combat_scene_characters(scene_id uuid);
   create table campaign_combat_scene_hexes(scene_id uuid,q int,r int);
   create table campaign_combat_scene_npcs(scene_id uuid);
   create table campaign_combat_scene_monsters(scene_id uuid);
   create function private.adventure_check_path(m campaign_maps,f adventure_map_figures,route jsonb)
    returns void language plpgsql stable as 'begin if route @> ''[[99,99]]''::jsonb then raise exception ''blocked'';end if;end';
   ${footprint}
   insert into campaign_maps values('${m}','${c}','Karta',800,40);
   insert into campaign_map_settings values('${c}','${m}');
   insert into campaign_locations values('${l}','${c}');
   insert into campaign_monsters values('${monster}','${c}','Vakt',true);
   set test.gm='yes';
  `);
  await db.exec(vitals);
  await db.query(sql);
  const figures=[2,4,7].map((q,i)=>({id:uid(),kind:'monster',source_id:monster,name:'Vakt '+i,q,r:3,
   player_visible:i!==2,side:'enemies',participates:true,art:'auto',footprint:{shape:i===2?'triangle3':'single',facing:1}}));
  const draft={figures,links:[{location:l,cells:[]}],terrain:[]};
  expect((await edit('save',{revision:0,draft})).errors).toEqual([]);
  await expect(edit('save',{revision:0,draft})).rejects.toThrow(/ändrats/);
  await db.exec("set test.gm='no';set role authenticated");
  await expect(edit('read')).rejects.toThrow(/Endast SL/);
  await expect(query('select * from private.place_maps')).rejects.toThrow();
  await db.exec("reset role;set test.gm='yes'");
  await edit('enable',{revision:1});
  await db.exec(`insert into game_sessions values('${s}','${c}','active');
   drop table campaign_combat_scene_characters,campaign_combat_scene_hexes,campaign_combat_scene_monsters,
     campaign_combat_scene_npcs,campaign_combat_scene_combatants,campaign_combat_scenes;`);
  await edit('open',{session:s,revision:2});
  await edit('open',{session:s,revision:2});
  const actors=async session=>(await query('select * from adventure_map_figures where session_id=$1 order by q',[session])).map((a,i)=>({
   id:uid(),figure_id:a.id,source_id:monster,visible_to_players:a.player_visible,q:a.q,r:a.r,sort_order:i,current_kp:10,max_kp:10,current_psy:4,max_psy:4,
   movement_max:6,state:{}}));
  const first=await actors(s);expect(first).toHaveLength(3);
  const fight=await play(s,2,first);
  expect(await play(s,2,await actors(s))).toBe(fight);
  await db.exec("update combat_instances set status='paused'");
  expect(await play(s,2,await actors(s))).toBe(fight);
  expect(await one('select count(*)::int from combat_instances')).toBe(1);
  await db.exec("update combat_instances set status='active'");
  await expect(query('update adventure_map_figures set q=6,r=4 where id=$1',[figures[0].id])).rejects.toThrow(/blockerad/);
  await db.exec(`update combatants set current_kp=6,visible_to_players=true where id='${first[2].id}';
   update combatants set current_kp=0,status='dead' where id='${first[1].id}';
   update combat_instances set settings=settings||'{"turn_undo_current":{"secret":true}}' where id='${fight}';
   update combat_instances set status='completed' where id='${fight}';
   update game_sessions set status='closed';
   insert into game_sessions values('${next}','${c}','active');`);
  expect(await one("select settings?'turn_undo_current' from combat_instances")).toBe(false);
  expect(await one('select read_place_undo($1)',[fight])).toEqual({turn_undo_current:{secret:true}});
  await edit('open',{session:next,revision:2});
  const pieces=await actors(next);expect(pieces).toHaveLength(2);
  const second=await play(next,3,pieces);
  expect(await query('select current_kp,visible_to_players from combatants where combat_id=$1 order by q',[second])).toEqual([
   {current_kp:10,visible_to_players:true},{current_kp:6,visible_to_players:true}]);
  expect(await one("select status from combatants where id=$1",[first[1].id])).toBe('dead');
 }finally{await db.close();}
},30000);

it('checks the outer hexes of a large figure at each intermediate step',()=>{
 const map={width:900,height:700,pixels_per_meter:30},grid=adventureGrid(map,{}),start={q:1,r:3},end={q:3,r:3};
 const run=offsets=>adventureRoute(map,grid,start,end,new Set(['2,4']),()=>false,2,
   (q,r)=>[[q+1,r]],(a,b)=>Math.abs(a.q-b.q),offsets).next().value;
 expect(hexCenter(grid,2,4)[0]).toBeGreaterThan(0);
 expect(run([{q:0,r:0}])).toHaveLength(2);
 expect(run([{q:0,r:0},{q:0,r:1}])).toBeNull();
});

it('starts directly from the live figures without scene requests and leaves bystanders in exploration',async()=>{
 vi.stubGlobal('document',{querySelector:()=>null,getElementById:()=>({after:()=>{}}),createElement:()=>({setAttribute:()=>{}})});
 vi.stubGlobal('window',{});
 vi.stubGlobal('askConfirm',async()=>true);
 vi.stubGlobal('combatSourceStats',()=>({movement_max:5}));
 vi.stubGlobal('combatFootprintShape',a=>a.state.footprint.shape);
 vi.stubGlobal('combatFootprintFacing',a=>a.state.footprint.facing);
 vi.stubGlobal('combatBuildInitiative',a=>({order:[a[0].id]}));
 const db=vi.fn(async path=>path.startsWith('campaign_monsters?')?[]:'fight');
 vi.stubGlobal('dbJson',db);
 try{
  const {startEncounter}=await import('../features/map/adventure-encounter.js');
  const monster={id:uid(),monster_id:uid(),q:2,r:3,name:'Vakt',player_visible:true,footprint:{shape:'triangle3',facing:1}};
  await startEncounter({gm:true,place:{ready:true,revision:4},map:{id:uid()},campaign:uid(),session:uid(),
   rows:[{...monster,id:uid(),player_visible:false},monster,{...monster,id:uid(),place_participates:false}]});
  expect(db.mock.calls.map(([p])=>p.split('?')[0])).toEqual(['campaign_monsters','rpc/play_place_encounter']);
  const payload=JSON.parse(db.mock.calls[1][1].body);
  expect(payload.p_actors).toHaveLength(2);
  expect(payload.p_actors.map(a=>a.sort_order)).toEqual([0,1]);
  expect(JSON.stringify(payload.p_actors)).not.toMatch(/scene_/);
  expect(payload.p_actors[0].figure_id).toBe(monster.id);
  expect(payload.p_actors[0].state.footprint).toEqual(monster.footprint);
 }finally{vi.unstubAllGlobals();}
});
