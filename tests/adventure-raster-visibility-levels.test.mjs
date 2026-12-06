import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';

const sql=readFileSync(new URL('../supabase/migrations/20261206232000_adventure_raster_visibility_levels.sql',import.meta.url),'utf8');

it('returns three internal visibility levels only to the raster service',async()=>{
  const db=new PGlite();
  const id=()=>crypto.randomUUID();
  const [map,hidden,campaign,explored,known,unknown]=Array.from({length:6},id);
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table campaign_maps(id uuid,campaign_id uuid,image_path text,width int,height int,player_visible boolean);
      create table campaign_map_areas(id uuid default gen_random_uuid(),map_id uuid,campaign_id uuid,location_id uuid,shape_type text,shape_data jsonb,sort_order int);
      create table campaign_location_state(campaign_id uuid,location_id uuid,status text);
      insert into campaign_maps values ('${map}','${campaign}','art',20,10,true),('${hidden}','${campaign}','hidden-art',20,10,false);
      insert into campaign_map_areas(map_id,campaign_id,location_id,shape_type,shape_data,sort_order)
      values ('${map}','${campaign}','${explored}','rect','{}',1),('${map}','${campaign}','${known}','rect','{}',2),
        ('${map}','${campaign}','${unknown}','rect','{}',3);
      insert into campaign_location_state values ('${campaign}','${explored}','explored'),('${campaign}','${known}','unexplored');
      grant select on campaign_maps,campaign_map_areas,campaign_location_state to service_role;
    `);
    await db.exec(sql);
    const plan=mapId=>db.query('select adventure_raster_plan($1) as plan',[mapId]).then(r=>r.rows[0].plan);
    await db.exec('set role authenticated');
    await expect(plan(map)).rejects.toThrow(/permission denied/);
    await db.exec('reset role; set role anon');
    await expect(plan(map)).rejects.toThrow(/permission denied/);
    await db.exec('reset role; set role service_role');
    const result=await plan(map);
    expect(result.areas.map(({status,explored})=>[status,explored])).toEqual([['explored',true],['unexplored',false],['unknown',false]]);
    expect(result.areas.every(area=>!('location_id' in area))).toBe(true);
    expect(await plan(hidden)).toBeNull();
  }finally{await db.close();}
},15000);
