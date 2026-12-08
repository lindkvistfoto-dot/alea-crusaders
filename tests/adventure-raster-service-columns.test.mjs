import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';

const migration = name => readFileSync('supabase/migrations/'+name+'.sql','utf8');

it('gives the Edge role enough access to render both maps without granting clients access to private plans',async()=>{
  const db=new PGlite();
  try {
    const one="'00000000-0000-4000-8000-000000000001'";
    const two="'00000000-0000-4000-8000-000000000002'";
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table campaign_maps(id uuid,campaign_id uuid,image_path text,width int,height int,player_visible bool,fully_revealed bool,created_by text);
      create table campaign_map_areas(id uuid,campaign_id uuid,map_id uuid,location_id uuid,shape_type text,shape_data jsonb,sort_order int);
      create table campaign_location_state(campaign_id uuid,location_id uuid,status text);
      create table combat_instances(id uuid,campaign_id uuid,session_id uuid,map_id uuid,status text,settings jsonb,started_by text);
      create table game_sessions(id uuid,campaign_id uuid,status text);
      insert into campaign_maps values (${one},${one},'private',10,20,true,true,null);
      insert into campaign_map_areas values (${one},${one},${one},${one},'rect','{}',1);
      insert into campaign_location_state values (${one},${one},'explored');
      insert into game_sessions values (${one},${one},'active');
      insert into combat_instances values (${two},${one},${one},${one},'active','{"origin":"adventure","position_scope":"battle"}',null);
      grant select(id,campaign_id,image_path,width,height) on campaign_maps to service_role;
    `);
    await db.exec(migration('20261206232000_adventure_raster_visibility_levels'));
    await db.exec(migration('20261206235700_prepared_adventure_raster_plan'));
    const overview=`select adventure_raster_plan(${one}) as plan`;
    const battle=`select prepared_adventure_raster_plan(${one},${two}) as plan`;
    await db.exec('set role service_role');
    await expect(db.query(overview)).rejects.toMatchObject({code:'42501'});
    await db.exec('reset role');
    await db.exec(migration('20261208063031_adventure_raster_service_columns'));
    await db.exec('set role service_role');
    expect((await db.query(overview)).rows[0].plan.areas[0].status).toBe('explored');
    expect((await db.query(battle)).rows[0].plan.path).toBe('private');
    await expect(db.query('select started_by from combat_instances')).rejects.toMatchObject({code:'42501'});
    await expect(db.query('update campaign_maps set player_visible=false')).rejects.toMatchObject({code:'42501'});
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      for(const sql of [overview,battle,'select settings from combat_instances']){
        await expect(db.query(sql)).rejects.toMatchObject({code:'42501'});
      }
    }
  } finally {await db.close()}
},20000);
