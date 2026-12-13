import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';
import {freshTestEnemies,battleDraftRows,toBattleDraft} from '../features/map/adventure-battle-setup.js';

const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');

it('starts, moves, pauses, resumes and ends a prepared battle without changing exploration positions',async()=>{
  const db=new PGlite();
  const id=()=>crypto.randomUUID();
  const [campaign,overview,detail,session,hero,gm,monster,marker]=Array.from({length:8},id);
  const query=(sql,args)=>db.query(sql,args).then(result=>result.rows);
  const figure={id:id(),kind:'character',source_id:hero,q:3,r:4,player_visible:true};
  const foe={id:id(),kind:'monster',source_id:monster,q:4,r:4,player_visible:false};
  const actors=[figure,foe].map((row,sort_order)=>({id:id(),figure_id:row.id,q:99,r:99,controller_user_id:id(),
     current_kp:9,max_kp:9,current_psy:4,max_psy:4,movement_max:8,sort_order,state:{}}));
  const order={order:[actors[0].id]};
  const start=(revision=1,scene=null,list=actors)=>query(
    'select start_prepared_adventure_encounter($1,$2,$3,$4,$5,$6,$7) as id',
    [campaign,session,detail,revision,scene,JSON.stringify(list),JSON.stringify(order)]).then(rows=>rows[0].id);
  try{
    await db.exec(`
      create role authenticated; create role anon; create role service_role; create schema private; create schema auth;
      create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''fixture.actor'',true),'''')::uuid';
      create function private.is_admin() returns bool language sql as 'select false';
      create function private.is_campaign_gm(uuid) returns bool language sql as 'select $1::text=current_setting(''fixture.gm'',true)';
      create function private.lock_adventure_encounter_slot(uuid) returns void language sql as 'select pg_advisory_xact_lock(hashtextextended($1::text,0))';
      create table game_sessions(id uuid primary key,campaign_id uuid,status text,unique(id,campaign_id));
      create table campaign_maps(id uuid primary key,campaign_id uuid,name text,player_visible boolean,fully_revealed boolean,
        width integer default 320,height integer default 320,pixels_per_meter double precision default 10,objects_initialized_at timestamptz,image_path text default 'battle.webp',unique(id,campaign_id));
      create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
      create table characters(id uuid,campaign_id uuid,is_npc bool,name text,owner_id uuid);
      create table campaign_npcs(id uuid,campaign_id uuid,name text,active bool);
      create table campaign_monsters(id uuid,campaign_id uuid,name text,active bool);
      create table adventure_map_figures(id uuid,map_id uuid,session_id uuid,character_id uuid,q integer,r integer);
      create table combat_instances(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,name text,status text,
        round_number integer,phase text,initiative jsonb,settings jsonb,started_by uuid,started_at timestamptz,active_actor_id uuid);
      create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,
        name_snapshot text,side text,controller_user_id uuid,q integer,r integer,flying boolean,visible_to_players boolean,
        current_kp integer,max_kp integer,current_psy integer,max_psy integer,movement_max numeric,movement_remaining numeric,
        status text,state jsonb,sort_order integer);
      create table combat_log(combat_id uuid,campaign_id uuid,round_number integer,phase text,actor_id uuid,
        event_type text,message text,details jsonb,player_visible boolean);
      create table combat_hexes(combat_id uuid,campaign_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
      create table campaign_combat_scenes(id uuid,campaign_id uuid,map_id uuid);
      create table campaign_combat_scene_hexes(scene_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
      create table adventure_hex_state(session_id uuid,map_id uuid,epoch integer default 0);
      create table campaign_map_academy(map_id uuid,configuration jsonb);
      create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
      create table campaign_map_objects(map_id uuid,object_definition_id uuid,live bool,movement_blocking bool,
        scale_factor numeric,x double precision,y double precision,rotation numeric);
      create function public.alea_move_multhex(uuid,integer,integer,numeric,jsonb) returns jsonb language plpgsql as $$
        begin update public.combatants set q=($5->-1->>'q')::int,r=($5->-1->>'r')::int,movement_remaining=$4-1 where id=$1;
          return '{}'::jsonb;end $$;
      insert into game_sessions values ('${session}','${campaign}','active');
      insert into campaign_maps(id,campaign_id,name,player_visible,fully_revealed)
      values ('${overview}','${campaign}','Skelettbyn',true,false),('${detail}','${campaign}','Bystrid',true,false);
      insert into campaign_map_settings values ('${campaign}','${overview}');
      insert into characters values ('${hero}','${campaign}',false,'Astrid','${gm}');
      insert into campaign_monsters values ('${monster}','${campaign}','Skelett',true);
      insert into adventure_map_figures values ('${marker}','${overview}','${session}','${hero}',8,6);
      grant select,update on combat_instances to authenticated;
      grant select on campaign_maps,combat_instances,game_sessions to service_role;
    `);
    const path=migration('20261124220311_adventure_living_hex.sql');
    await db.exec(path.slice(path.indexOf('create function private.adventure_check_path('),path.indexOf('-- V1 clients may still place figures.')));
    await db.exec(migration('20261206194000_adventure_battle_preparation.sql'));
    await db.exec(migration('20261206210500_adventure_battle_preparation_per_map.sql'));
    await db.exec(migration('20261206235700_prepared_adventure_raster_plan.sql'));
    await db.exec(migration('20261206235900_start_prepared_adventure_encounter.sql'));
    await db.exec(migration('20261207063000_stage_prepared_adventure_initiative.sql'));
    await db.exec(migration('20261207074000_play_current_adventure_battle_map.sql'));
    await db.exec(`
      create trigger adventure_encounter_session_slot before insert or update of status,session_id,map_id,settings on combat_instances
        for each row execute function private.guard_adventure_encounter_slot();
      create trigger follow_adventure_combatant after update of q,r on combatants
        for each row when ((old.q,old.r) is distinct from (new.q,new.r)) execute function private.follow_adventure_combatant();
      set role authenticated; set fixture.actor='${gm}'; set fixture.gm='${campaign}';
    `);
    const save=()=>query('select save_adventure_battle_preparation_for_map($1,$2,$3,0,$4)',
      [campaign,session,detail,JSON.stringify([figure,foe])]);
    await save();
    await expect(start()).rejects.toThrow(/hela stridskartan/);
    await db.exec('reset role; update campaign_maps set fully_revealed=true; set role authenticated');
    await expect(start(2)).rejects.toThrow(/sparad uppställning/);
    await expect(start(1,id())).rejects.toThrow(/stridsscenen/i);
    await expect(start(1,null,[actors[0]])).rejects.toThrow(/matcha/);
    await db.exec("set fixture.gm='player'");
    await expect(start()).rejects.toThrow(/Endast SL/);
    await db.exec(`set fixture.gm='${campaign}'`);
    const legacy=id();
    await db.exec(`reset role;
      insert into combat_instances(id,campaign_id,status,settings) values ('${legacy}','${campaign}','active','{}');
      insert into combatants (id,combat_id,campaign_id,source_type,source_id,side)
        values ('${id()}','${legacy}','${campaign}','character','${hero}','heroes');
      set role authenticated;`);
    await expect(start()).rejects.toThrow(/En rollperson deltar redan/);
    await db.exec(`reset role;
      delete from combatants where combat_id='${legacy}';
      update combat_instances set status='completed' where id='${legacy}';
      set role authenticated;`);
    const staged=()=>query('select open_prepared_adventure_encounter($1,$2,$3,1,null,$4) as id',
      [campaign,session,detail,JSON.stringify(actors)]).then(rows=>rows[0].id);
    const combat=await staged();
    const read=()=>query('select phase,active_actor_id,initiative from combat_instances where id=$1',[combat]).then(r=>r[0]);
    const roll=(smi={[actors[0].id]:12})=>query('select roll_prepared_adventure_opening_initiative($1,$2) as result',
      [combat,JSON.stringify(smi)]).then(r=>r[0].result);
    expect(await read()).toMatchObject({phase:'initiative',active_actor_id:null,initiative:{status:'pending',order:[],results:[]}});
    await db.exec("set fixture.gm='player'");
    await expect(roll()).rejects.toThrow(/Endast SL/);
    await db.exec(`set fixture.gm='${campaign}'`);
    await expect(roll({[actors[1].id]:99})).rejects.toThrow(/Deltagarna/);
    expect((await read()).phase).toBe('initiative');
    const raster=(map=detail,fight=combat)=>query('select prepared_adventure_raster_plan($1,$2) as plan',[map,fight]).then(r=>r[0].plan);
    await expect(raster()).rejects.toThrow(/permission denied/);
    await db.exec('reset role; set role service_role');
    const art=await raster();
    expect(art).toEqual({width:320,height:320,path:'battle.webp',encounter:combat,areas:[{
      status:'explored',explored:true,shape_type:'rect',shape_data:{x:0,y:0,width:320,height:320}
    }]});
    expect(await raster(overview)).toBeNull();
    expect(await raster(detail,legacy)).toBeNull();
    await db.exec(`reset role; update campaign_maps set player_visible=false where id='${detail}'; set role service_role;`);
    expect(await raster()).toBeNull();
    await db.exec(`reset role; update campaign_maps set player_visible=true where id='${detail}'; set role authenticated;`);
    await expect(start()).rejects.toThrow(/öppen strid/);
    await expect(staged()).rejects.toThrow(/öppen strid/);
    const receipt=await roll();
    expect(receipt).toMatchObject({status:'resolved',order:[actors[0].id],results:[{name:'Astrid',smi:12,rank:1}]});
    expect(receipt.results[0].die).toBeGreaterThanOrEqual(1);
    expect(receipt.results[0].die).toBeLessThanOrEqual(10);
    expect(receipt.results[0].total).toBe(12+receipt.results[0].die);
    expect(await roll({[actors[0].id]:99})).toEqual(receipt);
    expect(await read()).toMatchObject({phase:'movement',active_actor_id:actors[0].id});
    await db.exec('reset role');
    expect(await query('select actor_id,player_visible from combat_log where combat_id=$1',[combat]))
      .toEqual([{actor_id:actors[0].id,player_visible:true}]);
    await db.exec('set role authenticated');
    await query('select move_adventure_combatant($1,3,4,8,$2)',[actors[0].id,JSON.stringify([{q:3,r:5}])]);
    await query('select set_adventure_encounter_paused($1,true)',[combat]);
    await query('select set_adventure_encounter_paused($1,false)',[combat]);
    await query("update combat_instances set status='completed' where id=$1",[combat]);
    await db.exec('reset role; set role service_role');
    expect(await raster()).toBeNull();
    await db.exec('reset role');
    expect(await query('select active_map_id from campaign_map_settings')).toEqual([{active_map_id:overview}]);
    expect(await query('select map_id,q,r from adventure_map_figures')).toEqual([{map_id:overview,q:8,r:6}]);
    expect(await query("select q,r,controller_user_id,visible_to_players from combatants where source_id=$1",[hero]))
      .toEqual([{q:3,r:5,controller_user_id:gm,visible_to_players:true}]);
    expect(await query("select visible_to_players from combatants where source_id=$1",[monster])).toEqual([{visible_to_players:false}]);
    const playActors=actors.map(row=>({...row,id:id()}));
    const play=(smi={[playActors[0].id]:12})=>query('select play_prepared_adventure_encounter($1,$2,$3,1,null,$4,$5) as id',
      [campaign,session,detail,JSON.stringify(playActors),JSON.stringify(smi)]).then(rows=>rows[0].id);
    await db.exec('set role authenticated');
    await expect(play()).rejects.toThrow(/Gör kartan aktuell/);
    await db.exec(`reset role; update campaign_map_settings set active_map_id='${detail}'; set role authenticated;`);
    await db.exec("set fixture.gm='player'");
    await expect(play()).rejects.toThrow(/Endast SL/);
    await db.exec(`set fixture.gm='${campaign}'`);
    await expect(play({[playActors[1].id]:12})).rejects.toThrow(/Deltagarna/);
    expect(await query("select id from combat_instances where status='active'")).toEqual([]);
    const played=await play();
    expect(await query('select phase,active_actor_id from combat_instances where id=$1',[played]))
      .toEqual([{phase:'movement',active_actor_id:playActors[0].id}]);
    await expect(play()).rejects.toThrow(/öppen strid/);
    await db.exec('reset role');
    expect(await query('select actor_id from combat_log where combat_id=$1',[played])).toEqual([{actor_id:playActors[0].id}]);
    expect(await query('select map_id,q,r from adventure_map_figures')).toEqual([{map_id:overview,q:8,r:6}]);

    // A previous attempt left a visible monster at 0 KP. Reuse the production
    // figure-vitals binder and reproduce the old failure before applying the fix.
    const vitals=migration('20261209211500_shared_character_vitals.sql');
    await db.exec(vitals.slice(vitals.indexOf('create table private.figure_vital_owner'),
      vitals.indexOf('-- Kandra restores the original sheet values')));
    await db.exec(`update combat_instances set status='completed' where id='${played}';
      update combatants set current_kp=0,status='dead' where id='${playActors[1].id}';
      set role authenticated;`);
    const saveLineup=(revision,lineup)=>query('select save_adventure_battle_preparation_for_map($1,$2,$3,$4,$5)',
      [campaign,session,detail,revision,JSON.stringify(lineup)]);
    const oldLineup=[figure,{...foe,player_visible:true}];
    await saveLineup(1,oldLineup);
    const replay=(revision,lineup,extra={})=>{
      const next=actors.map((row,index)=>({...row,id:id(),figure_id:lineup[index].id}));
      const smi={...Object.fromEntries(next.map(row=>[row.id,12])),...extra};
      return query('select play_prepared_adventure_encounter($1,$2,$3,$4,null,$5,$6) as id',
        [campaign,session,detail,revision,JSON.stringify(next),JSON.stringify(smi)]).then(rows=>rows[0].id);
    };
    await expect(replay(2,oldLineup)).rejects.toThrow(/Deltagarna/);
    await db.exec(`reset role;
      alter table adventure_map_figures add column player_visible boolean;
      create table private.adventure_summons(id uuid, campaign uuid, caster uuid,
        last_actor uuid, fighting uuid, remaining integer, visible boolean);`);
    await db.exec(migration('20261213181322_prepared_play_reconcile_initiative.sql'));
    await db.exec('set role authenticated');
    await expect(replay(2,oldLineup,{[id()]:12})).rejects.toThrow(/Deltagarna/);
    const continued=await replay(2,oldLineup);
    await db.exec('reset role');
    expect(await query("select round_number,phase,jsonb_array_length(initiative->'order') as actors from combat_instances where id=$1",[continued]))
      .toEqual([{round_number:1,phase:'movement',actors:1}]);
    expect(await query("select current_kp,status from combatants where combat_id=$1 and source_type='monster'",[continued]))
      .toEqual([{current_kp:0,status:'dead'}]);
    await query("update combat_instances set status='completed' where id=$1",[continued]);
    await db.exec('set role authenticated');
    const renewed=toBattleDraft(freshTestEnemies(battleDraftRows({figures:oldLineup})));
    await saveLineup(2,renewed);
    await expect(saveLineup(2,renewed)).rejects.toThrow(/uppställning|förberedelsen/i);
    const rematch=await replay(3,renewed);
    expect(await query("select round_number,phase,jsonb_array_length(initiative->'order') as actors from combat_instances where id=$1",[rematch]))
      .toEqual([{round_number:1,phase:'movement',actors:2}]);
    await db.exec('reset role');
    expect(await query("select current_kp,status,q,r from combatants where combat_id=$1 and source_type='monster'",[rematch]))
      .toEqual([{current_kp:9,status:'active',q:foe.q,r:foe.r}]);
    expect(await query('select current_kp,status from combatants where id=$1',[playActors[1].id]))
      .toEqual([{current_kp:0,status:'dead'}]);
  }finally{await db.close();}
},15000);
