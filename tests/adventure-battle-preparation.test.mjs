import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';

const migration=readFileSync(new URL('../supabase/migrations/20261206194000_adventure_battle_preparation.sql',import.meta.url),'utf8');

const movementSql=readFileSync(new URL('../supabase/migrations/20261124220311_adventure_living_hex.sql',import.meta.url),'utf8');
const pathValidation=movementSql.slice(movementSql.indexOf('create function private.adventure_check_path('),
  movementSql.indexOf('-- V1 clients may still place figures.'));

it('keeps SL battle staging private and separate from exploration, including rollback and stale tabs',async()=>{
  const db=new PGlite();
  const id=()=>crypto.randomUUID();
  const [campaign,other,overview,detail,foreignMap,session,foreignSession,hero,npc,monster,foreignHero,marker]=Array.from({length:12},id);
  const query=(sql,args)=>db.query(sql,args).then(result=>result.rows);
  const save=(figures,rev=0,map=detail,s=session,c=campaign)=>
    query('select save_adventure_battle_preparation($1,$2,$3,$4,$5) as draft',[c,s,map,rev,JSON.stringify(figures)]).then(rows=>rows[0].draft);
  const read=(c=campaign,s=session)=>
    query('select read_adventure_battle_preparation($1,$2) as draft',[c,s]).then(rows=>rows[0].draft);
  const actor={id:id(),kind:'character',source_id:hero,q:3,r:4,player_visible:true};
  const encounter=[actor,{id:id(),kind:'npc_character',source_id:npc,q:4,r:4,player_visible:false},
    {id:id(),kind:'monster',source_id:monster,q:5,r:4,player_visible:false}];

  try{
    await db.exec(`
      create role authenticated; create role anon; create schema private;
      create table game_sessions(id uuid primary key,campaign_id uuid,status text,unique(id,campaign_id));
      create table campaign_maps(id uuid primary key,campaign_id uuid,player_visible boolean,width integer default 320,height integer default 320,
        pixels_per_meter double precision default 10,objects_initialized_at timestamptz,unique(id,campaign_id));
      create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
      create table characters(id uuid,campaign_id uuid,is_npc bool);
      create table campaign_npcs(id uuid,campaign_id uuid);
      create table campaign_monsters(id uuid,campaign_id uuid);
      create table adventure_map_figures(id uuid,map_id uuid,character_id uuid,q integer,r integer);
      create table combat_instances(id uuid);
      create function private.is_admin() returns bool language sql as 'select false';
      create function private.is_campaign_gm(uuid) returns bool language sql as
        'select $1::text = current_setting(''test.gm_campaign'',true)';
      create table campaign_map_academy(map_id uuid,configuration jsonb);
      create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
      create table campaign_map_objects(map_id uuid,object_definition_id uuid,live bool,movement_blocking bool,
        scale_factor numeric,x double precision,y double precision,rotation numeric);
      insert into game_sessions values ('${session}','${campaign}','active'),('${foreignSession}','${other}','active');
      insert into campaign_maps(id,campaign_id,player_visible) values ('${overview}','${campaign}',true),('${detail}','${campaign}',false),('${foreignMap}','${other}',true);
      insert into campaign_map_settings values ('${campaign}','${overview}');
      insert into characters values ('${hero}','${campaign}',false),('${npc}','${campaign}',true),('${foreignHero}','${other}',false);
      insert into campaign_monsters values ('${monster}','${campaign}');
      insert into adventure_map_figures values ('${marker}','${overview}','${hero}',8,6);
    `);
    await db.exec(pathValidation);
    await db.exec(migration);
    await db.exec(`set role authenticated; set test.gm_campaign='${campaign}'`);
    expect(await read()).toBeNull();
    await db.exec(`reset role;
      insert into arcane_object_definitions values ('${marker}',1,1);
      insert into campaign_map_objects values ('${detail}','${marker}',false,true,1,sqrt(3::float8)*50,60,0);
      set role authenticated`);
    await expect(save([actor])).rejects.toThrow(/blockerad/);
    await db.exec('reset role; delete from campaign_map_objects; set role authenticated');
    await expect(save([],0,foreignMap)).rejects.toThrow(/tillhör inte/);
    await expect(save([],0,detail,foreignSession)).rejects.toThrow(/inte aktivt/);
    await expect(save([{...actor,source_id:foreignHero}])).rejects.toThrow(/register/);
    await expect(save([{...actor,source_id:npc}])).rejects.toThrow(/register/);
    await expect(save([actor,{...actor,id:id(),q:4}])).rejects.toThrow(/dubbelbokad/);
    await expect(save([actor,{...encounter[1],q:actor.q}])).rejects.toThrow(/dubbelbokad/);
    await expect(save([{...actor,q:98}])).rejects.toThrow(/blockerad/);
    expect(await read()).toBeNull();
    const empty=await save([]);
    expect(empty).toEqual({map_id:detail,revision:1,figures:[]});
    const draft=await save(encounter,1);
    expect(draft).toEqual({map_id:detail,revision:2,figures:encounter});
    await expect(save([],0)).rejects.toThrow(/Läs om/);
    await expect(save([],1,overview)).rejects.toThrow(/Läs om/);
    await expect(save([{...actor,q:98}],2)).rejects.toThrow(/blockerad/);
    expect(await read()).toEqual(draft);
    await expect(read(other,foreignSession)).rejects.toThrow(/Endast SL/);
    await db.exec("set test.gm_campaign='player'");
    await expect(read()).rejects.toThrow(/Endast SL/);
    await expect(save([],2)).rejects.toThrow(/Endast SL/);
    await expect(query('select * from private.adventure_battle_preparations')).rejects.toThrow(/permission denied/);
    await db.exec("reset role; set role anon");
    await expect(read()).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    expect(await query('select active_map_id from campaign_map_settings')).toEqual([{active_map_id:overview}]);
    expect(await query('select id,map_id,character_id,q,r from adventure_map_figures'))
      .toEqual([{id:marker,map_id:overview,character_id:hero,q:8,r:6}]);
    expect(await query('select player_visible from campaign_maps where id=$1',[detail])).toEqual([{player_visible:false}]);
    expect(await query('select * from combat_instances')).toEqual([]);
    const perMap=readFileSync(new URL('../supabase/migrations/20261206210500_adventure_battle_preparation_per_map.sql',import.meta.url),'utf8');
    await db.exec(perMap);
    await db.exec(`set role authenticated; set test.gm_campaign='${campaign}'`);
    const saveOn=(map,revision,figures)=>query(
      'select save_adventure_battle_preparation_for_map($1,$2,$3,$4,$5) as draft',
      [campaign,session,map,revision,JSON.stringify(figures)]).then(rows=>rows[0].draft);
    const readOn=(map)=>query('select read_adventure_battle_preparation_for_map($1,$2,$3) as draft',
      [campaign,session,map]).then(rows=>rows[0].draft);
    expect(await readOn(detail)).toEqual(draft); // preserves the #1100 row through migration
    expect(await readOn(overview)).toBeNull();
    await expect(save([],2,overview)).rejects.toThrow(/Ladda om Alea/); // old tab cannot overwrite either map
    const second=await saveOn(overview,0,[{...actor,q:5,r:4}]);
    expect(second.revision).toBe(1);
    expect(await read()).toEqual(second);
    expect(await readOn(detail)).toEqual(draft);
    await expect(saveOn(overview,draft.revision,[])).rejects.toThrow(/Läs om/);
    await expect(saveOn(foreignMap,0,[])).rejects.toThrow(/tillhör inte/);
    const firstUpdated=await saveOn(detail,2,[{...actor,q:3,r:5}]);
    expect(await read()).toEqual(firstUpdated);
    expect(await readOn(overview)).toEqual(second);
    await db.exec("set test.gm_campaign='player'");
    await expect(readOn(detail)).rejects.toThrow(/Endast SL/);
    await expect(saveOn(detail,firstUpdated.revision,[])).rejects.toThrow(/Endast SL/);
    await db.exec('reset role');
    await query("update game_sessions set status='completed' where id=$1",[session]);
    await db.exec(`set role authenticated; set test.gm_campaign='${campaign}'`);
    expect(await read()).toBeNull();
    await expect(saveOn(detail,3,[])).rejects.toThrow(/inte aktivt/);
  }finally{await db.close();}
},15000);
