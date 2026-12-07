import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';

const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');

it('restores two attempts in the isolated DEV campaign, preserving logs and separate exploration',async()=>{
  const db=new PGlite(), campaign='573a14eb-6ffe-4060-967f-f55354ce0495';
  const [session,map,other,gm,hero,actor,marker,overview,overviewActor,overviewMarker,outsider]=Array.from({length:11},()=>crypto.randomUUID());
  const q=(sql,args)=>db.query(sql,args).then(result=>result.rows);
  const scalar=(sql,args)=>q(sql,args).then(([row])=>Object.values(row)[0]);
  const start=(id,mapId,actorId,markerId,separate)=>db.exec(`begin;
    insert into combat_instances(id,campaign_id,session_id,map_id,status,phase,round_number,settings,started_at)
      values ('${id}','${campaign}','${session}','${mapId}','active','movement',1,'${JSON.stringify({origin:'adventure',...(separate?{position_scope:'battle'}:{})})}',now());
    insert into combatants (id,combat_id,campaign_id,source_type,source_id,source_instance_key,name_snapshot,q,r,visible_to_players,
      current_kp,max_kp,current_psy,max_psy,movement_max,movement_remaining,status,state,sort_order)
      values ('${actorId}','${id}','${campaign}','character','${hero}','${markerId}','Mira',2,3,true,9,12,4,8,7,7,'active',
      '{"initiative_rank":1,"attack_profile":{"projectiles":[{"count":5}]}}',0);
    insert into combat_hexes(combat_id,campaign_id,q,r,movement_mode) values('${id}','${campaign}',8,8,'difficult');
    update combat_instances set active_actor_id='${actorId}' where id='${id}'; commit;`);
  const restart=id=>scalar('select restart_kandra_encounter($1)',[id]);
  const available=id=>scalar('select can_restart_kandra_encounter($1)',[id]);
  const fight=crypto.randomUUID(), restoredHp={KP:9,PSY:4,heroPoints:2};
  try{
    await db.exec(`
      create role authenticated; create role anon; create schema private; create schema auth; create schema kandra;
      create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''fixture.actor'',true),'''')::uuid';
      create function private.is_admin() returns bool language sql as 'select false';
      create function private.is_campaign_gm(uuid) returns bool language sql as
        'select $1::text=current_setting(''fixture.gm'',true)';
      create function kandra.assert_dev(uuid) returns void language plpgsql as $$
        begin if current_setting('fixture.dev',true) is distinct from 'yes' then raise insufficient_privilege; end if; end $$;
      create function private.lock_adventure_encounter_slot(uuid) returns void language sql
        as 'select pg_advisory_xact_lock(hashtextextended($1::text,0))';
      create table game_sessions(id uuid primary key,campaign_id uuid,status text);
      create table campaign_maps(id uuid primary key,campaign_id uuid);
      create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
      create table characters(id uuid,campaign_id uuid,data jsonb,updated_at timestamptz);
      create table adventure_map_figures(id uuid,campaign_id uuid,map_id uuid,session_id uuid,q integer,r integer,player_visible boolean);
      create table combat_instances(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,event_id uuid,name text,status text,
        round_number integer,phase text,initiative jsonb,settings jsonb,started_by uuid,started_at timestamptz,active_actor_id uuid,
        completed_at timestamptz,updated_at timestamptz);
      create unique index one_fight on combat_instances(session_id) where status='active';
      create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,
        name_snapshot text,side text,controller_user_id uuid,q integer,r integer,flying boolean,visible_to_players boolean,
        current_kp integer,max_kp integer,current_psy integer,max_psy integer,movement_max numeric,movement_remaining numeric,
        status text,state jsonb,sort_order integer);
      create table combat_log(combat_id uuid,campaign_id uuid,round_number integer,phase text,actor_id uuid,
        event_type text,message text,details jsonb,player_visible boolean);
      create table combat_actions(combat_id uuid, note text);
      create table combat_ammunition_spends(combat_id uuid);
      create table combatant_effects(combat_id uuid);
      create table combat_hexes(combat_id uuid,campaign_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
      create table chronicle_events(id int,combat_id uuid,corrects_event_id int,source_event_id int);
      grant usage on schema private to authenticated; grant select on chronicle_events to authenticated;
      insert into game_sessions values ('${session}','${campaign}','active');
      insert into campaign_maps values ('${map}','${campaign}'),('${other}','${campaign}');
      insert into campaign_map_settings values ('${campaign}','${map}');
      insert into adventure_map_figures values ('${marker}','${campaign}','${other}','${session}',8,6,true),
        ('${overviewMarker}','${campaign}','${other}','${session}',2,3,true);
      insert into characters values ('${hero}','${campaign}',
        '{"live":{"KP":9,"PSY":4,"heroPoints":2},"projectiles":[{"count":5}],"equipment":[{"equipId":"a","magicPowers":[{"id":"pow","property_key":"spell","charges_remaining":3,"uses_today":0}]}]}'),
        ('${outsider}','${crypto.randomUUID()}','{"live":{"KP":100}}');
      set fixture.actor='${gm}'; set fixture.gm='${campaign}'; set fixture.dev='yes';`);
    await db.exec(migration('20261207063000_stage_prepared_adventure_initiative.sql'));
    await db.exec(migration('20261207085000_kandra_combat_restart.sql'));
    await start(fight,map,actor,marker,true);
    await db.exec(`insert into chronicle_events values(1,'${fight}',null,null);
      insert into combat_actions values('${fight}','attack'); insert into combat_log(combat_id,message) values('${fight}','old roll');
      insert into combatant_effects values('${fight}'); insert into combat_ammunition_spends values('${fight}');
      update combatants set q=4,r=5,current_kp=0,current_psy=1,status='dead',movement_remaining=0 where id='${actor}';
      update characters set data='{"live":{"KP":1,"PSY":1,"heroPoints":0,"bonusExp":6},"projectiles":[{"count":2}],
        "equipment":[{"equipId":"a","magicPowers":[{"id":"pow","property_key":"spell","charges_remaining":0,"uses_today":2}]}],"notes":"keep"}'
        where id='${hero}';
      update combat_instances set round_number=4 where id='${fight}';
      set role authenticated; set fixture.gm='player';`);
    expect(await available(fight)).toBe(false);
    await expect(restart(fight)).rejects.toThrow(/Endast SL/);
    await db.exec(`set fixture.gm='${campaign}'; set fixture.dev='no';`);
    await expect(restart(fight)).rejects.toThrow(/Endast SL/);
    await db.exec(`set fixture.dev='yes';`);
    expect(await available(fight)).toBe(true);
    await db.exec(`reset role; update campaign_map_settings set active_map_id='${other}'; set role authenticated;`);
    await expect(restart(fight)).rejects.toThrow(/Gör stridens karta aktuell/);
    await db.exec(`reset role; update campaign_map_settings set active_map_id='${map}'; set role authenticated;`);
    const second=await restart(fight);
    expect(await restart(fight)).toBe(second);
    expect(await available(fight)).toBe(false);
    expect(await scalar('select count(*)::int from chronicle_effective_events')).toBe(0);
    await db.exec('reset role');
    expect(await scalar('select count(*)::int from chronicle_events')).toBe(1);
    expect(await scalar('select count(*)::int from combat_log where combat_id=$1',[fight])).toBe(1);
    expect(await scalar("select status from combat_instances where id=$1",[fight])).toBe('completed');
    expect(await scalar("select status from combat_instances where id=$1",[second])).toBe('active');
    expect(await scalar("select phase from combat_instances where id=$1",[second])).toBe('initiative');
    expect(await scalar("select count(*)::int from combat_actions where combat_id=$1",[second])).toBe(0);
    expect(await scalar("select count(*)::int from combatant_effects where combat_id=$1",[second])).toBe(0);
    expect(await scalar("select movement_mode from combat_hexes where combat_id=$1",[second])).toBe('difficult');
    expect(await scalar("select data from characters where id=$1",[hero])).toEqual({
      live:{...restoredHp,bonusExp:6},projectiles:[{count:5}],notes:'keep',
      equipment:[{equipId:'a',magicPowers:[{id:'pow',property_key:'spell',charges_remaining:3,uses_today:0}]}]
    });
    expect(await scalar("select data from characters where id=$1",[outsider])).toEqual({live:{KP:100}});
    expect(await q("select q,r from adventure_map_figures where id=$1",[marker])).toEqual([{q:8,r:6}]);
    expect(await q("select q,r,current_kp,current_psy,movement_remaining,status from combatants where combat_id=$1",[second]))
      .toEqual([{q:2,r:3,current_kp:9,current_psy:4,movement_remaining:'7',status:'active'}]);
    await expect(q("update combat_actions set note='stale' where combat_id=$1",[fight])).rejects.toThrow(/ersatts/);
    await expect(q("update combat_instances set status='active' where id=$1",[fight])).rejects.toThrow(/ersatts/);
    const roll=async id=>{
      const actorId=await scalar('select id from combatants where combat_id=$1',[id]);
      return scalar('select roll_prepared_adventure_opening_initiative($1,$2)',[id,JSON.stringify({[actorId]:10})]);
    };
    const roll2=await roll(second);
    expect(roll2.status).toBe('resolved');
    expect(await roll(second)).toEqual(roll2);
    const third=await restart(second);
    expect(third).not.toBe(second);
    expect(await scalar("select current_kp from combatants where combat_id=$1",[third])).toBe(9);
    await db.exec(`update combat_instances set status='completed' where id='${third}';
      update campaign_map_settings set active_map_id='${other}';`);
    await start(overview,other,overviewActor,overviewMarker,false);
    await db.exec(`update adventure_map_figures set q=6,r=6,player_visible=false where id='${overviewMarker}';`);
    const overviewSecond=await restart(overview);
    expect(await q("select q,r,player_visible from adventure_map_figures where id=$1",[overviewMarker]))
      .toEqual([{q:2,r:3,player_visible:true}]);
    expect((await roll(overviewSecond)).status).toBe('resolved');
  }finally{await db.close();}
},15000);
