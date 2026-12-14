import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {hiddenWallDB} from './fixtures/hidden-wall.mjs';
import {id} from './fixtures/icarus-db.mjs';

const migration=readFileSync(new URL('../supabase/migrations/20261214095128_movement_ground_reuse.sql',import.meta.url),'utf8');

it('reuses unchanged masks and keeps live objects, doors and barriers authoritative',async()=>{
 const db=await hiddenWallDB(),map=id(1);
 const rows=async(sql,v=[])=> (await db.query(sql,v)).rows;
 const run=async(action,v,k=id(16))=>rows('select edit_living_map_object($1,false,$2,$3,$4)',[map,action,k,v]);
 const set=cfg=>rows('update campaign_map_academy set configuration=$1',[cfg]);
 const config={geometry:[],pixelsPerMeter:20,lights:[],freeSight:{width:180,height:120,
  runs:Array.from({length:44},(_,i)=>[[180*i,22],[180*i+26,24]]).flat()}};
 const check=async()=>{
  const [r]=await rows(`select a::text=b::text as same,private.air_edge(a,1,4,2,4) as ok
   from campaign_maps m cross join lateral private.air_ground_for(m) a
   cross join lateral private.old_ground(m) b`);
  expect(r.same).toBe(true);
  return r.ok;
 };
 const count=async()=>Number((await rows('select count(*) n from private.movement_mask'))[0].n);
 try{
  await db.exec('alter table campaign_map_academy add primary key(map_id);delete from campaign_map_objects;');
  const [{src}]=await rows("select pg_get_functiondef('private.air_ground_for(public.campaign_maps)'::regprocedure) as src");
  await db.exec(src.replace('air_ground_for','old_ground'));
  await set(config);
  await db.exec(migration);
  expect(await count()).toBe(1);
  expect(await check()).toBe(false);
  const [access]=await rows(`select has_table_privilege('authenticated','private.movement_mask','SELECT') as can_read,
    has_table_privilege('anon','private.movement_mask','INSERT') as can_write,
    has_function_privilege('authenticated','private.refresh_movement_mask()','EXECUTE') as can_call`);
  expect(access).toEqual({can_read:false,can_write:false,can_call:false});
  const [{id:wicket}]=await rows("select id from arcane_object_definitions where object_key='map-door-wicket'");
  await run('place_door',{definition:wicket,x:120,y:120,rotation:90,scale_factor:1/.85,player_visible:true});
  await run('edit',{player_visible:true});
  expect(await check()).toBe(false);
  await run('edit',{opening_grade:-1,door_swing:-90});
  expect(await check()).toBe(true);
  await run('edit',{opening_grade:0});
  expect(await check()).toBe(false);
  await run('remove',{});
  await set({...config,freeSight:{...config.freeSight,runs:[[0,21600]]}});
  expect(await check()).toBe(true);
  await db.exec('begin');
  await set(config);
  expect(await check()).toBe(false);
  await db.exec('rollback');
  expect(await check()).toBe(true);
  await db.exec("update private.movement_mask set runs='[]',pixels='{}'");
  expect(await check()).toBe(true);
  await db.exec('delete from private.movement_mask');
  expect(await check()).toBe(true);
  await set({...config,freeSight:{...config.freeSight,runs:[]}});
  expect(await count()).toBe(0);
  expect(await check()).toBe(true);
  await set(config);
  expect(await count()).toBe(1);
  await db.exec('delete from campaign_map_academy');
  expect(await count()).toBe(0);
  expect(await check()).toBe(true);
  await db.exec(`insert into campaign_map_objects(id,campaign_id,map_id,x,y,rotation,scale_factor,object_definition_id,live,
      player_visible,movement_blocking,light_blocking,layer_order,locked) values
    ('${id(21)}','${map}','${map}',202,200,0,1,'${id(4)}',false,true,true,false,2,false)`);
  expect(await check()).toBe(false);
  await db.exec('update campaign_map_objects set x=700');
  expect(await check()).toBe(true);
  await db.exec('update campaign_map_objects set x=202;update campaign_maps set objects_initialized_at=now()');
  expect(await check()).toBe(true);
  await db.exec('update campaign_map_objects set live=true');
  expect(await check()).toBe(false);
 }finally{await db.close();}
},30000);
