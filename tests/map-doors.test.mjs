import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {openingDB} from './fixtures/living-objects.mjs';
import {id} from './fixtures/icarus-db.mjs';
import {fitDoor,doorEnds,doorAngle,doorLeaf} from '../features/map/door-geometry.js';
import {doorBetween,touchable} from '../features/map/open-spell.js';

it('fits either hinge to two points at every bearing and keeps it fixed when swinging',()=>{
 const def={width_m:1.25};
 expect(fitDoor([0,2],[0,2],def,40)).toBeNull();
 expect(fitDoor([1,1],[1,4],def,0)).toBeNull();
 for(let i=0;i<360;i++){
  const a=[177,180],b=[177+75*Math.cos(i*Math.PI/180),180+75*Math.sin(i*Math.PI/180)];
  const row=fitDoor(a,b,def,40);
  expect(row.rotation).toBeCloseTo(i);
  expect(row.scale_factor).toBeCloseTo(1.5);
  for(const angle of [90,-90,-36,53]){
   const leaf=doorLeaf({...row,opened:true,door_swing:angle,width:75});
   const [hinge]=doorEnds(leaf,75);
   expect(hinge[0]).toBeCloseTo(a[0]);expect(hinge[1]).toBeCloseTo(a[1]);
  }
 }
 expect(doorAngle({opening:{grade:-1}})).toBe(90);
 expect(doorAngle({door_swing:90})).toBe(0);
});

it('places, snapshots and edits one door, keeps spells and player projections in sync',async()=>{
 const db=await openingDB(),f=id(1),key=id(16);
 const sql=readFileSync(new URL('../supabase/migrations/20261212192500_map_door_placement.sql',import.meta.url),'utf8');
 const query=async (q,p=[])=>(await db.query(q,p)).rows;
 const run=async(action,values={},live=false,object=key)=>(await query('select edit_living_map_object($1,$2,$3,$4,$5) id',[f,live,action,object,JSON.stringify(values)]))[0].id;
 const read=async(live=false)=>(await query('select * from campaign_map_objects where id=$1 or prepared_id=$1 order by live',[key]))[+live];
 const projected=async()=> (await query('select read_open_spell_objects($1) data',[f]))[0].data.find(x=>x.id===key);
 try{
  await db.exec(`
   alter table arcane_object_definitions add column active boolean default true,add column campaign_id uuid,
     add column default_rotation numeric default 0,add column max_bep integer,
     add column movement_blocking bool default false,add column light_blocking bool default false,
     add column shadow_casting bool default false;
   update arcane_object_definitions set height_m=2;
   create or replace function private.is_campaign_map_object_discovered(uuid,uuid,point) returns boolean language sql as $$select true$$;
   `+sql);
  // A legacy manual door keeps its custom flags until the GM selects a state.
  await run('place',{definition:f,x:440,y:350},false,id(21));
  await run('edit',{door_swing:-90},false,id(21));
  const legacy=async()=> (await query('select movement_blocking,light_blocking from campaign_map_objects where id=$1',[id(21)]))[0];
  expect(await legacy()).toEqual({movement_blocking:false,light_blocking:false});
  await run('edit',{opening_grade:null,door_swing:-90},false,id(21));
  expect(await legacy()).toEqual({movement_blocking:true,light_blocking:true});
  await run('remove',{},false,id(21));
  const geom=fitDoor([375,225],[375,275],{width_m:1.25},32);
  const args={...geom,definition:f};
  await expect(run('place_door',{...args,definition:id(4)})).rejects.toThrow(/dörr/);
  await expect(run('place_door',{...args,scale_factor:0})).rejects.toThrow();
  expect(await run('place_door',args)).toBe(key);
  expect(await run('place_door',args)).toBe(key);
  expect(await read()).toMatchObject({x:375,y:250,rotation:'90',scale_factor:'1.25',movement_blocking:true,light_blocking:true,door_swing:90,opening:null});
  const closed=await projected();
  expect(closed).toMatchObject({kind:'door',unlocked:true,opened:false});
  expect(touchable([closed],[closed])).toEqual([]);
  expect(doorBetween([closed],[350,250],[400,250])).toBe(true);
  await run('edit',{door_swing:-90,rotation:270});
  await run('edit',{opening_grade:0});
  expect((await read()).door_swing).toBe(-90);
  const door=await projected();
  expect(touchable([door],[door])).toHaveLength(1);
  const player=async()=> (await query('select read_adventure_player_objects($1) data',[f]))[0].data.find(r=>r.id===key);
  expect(await player()).toMatchObject({opening_kind:'door',door_swing:-90,opened:false});
  expect(await player()).not.toHaveProperty('opening');
  expect((await query('select resolve_open_spell($1,$2,$3,$4,null) data',[id(8),key,door.version,JSON.stringify({roll:2,success:true})]))[0].data.opening.outcome).toBe('plain');
  expect(await read(true)).toMatchObject({movement_blocking:false,light_blocking:false,door_swing:-90,opening:{grade:-1}});
  expect(await read()).toMatchObject({movement_blocking:true,opening:{grade:0}});
  await expect(run('edit',{door_swing:0},true)).rejects.toThrow();
  await expect(run('edit',{door_swing:-91},true)).rejects.toThrow();
  await expect(run('edit',{door_swing:-25},true)).rejects.toThrow();
  await run('edit',{opening_grade:-1,door_swing:-25},true);
  expect(await read(true)).toMatchObject({movement_blocking:true,light_blocking:true,door_swing:-25});
  await run('edit',{opening_grade:-1,door_swing:-69},true);
  expect(await read(true)).toMatchObject({movement_blocking:true,light_blocking:false});
  expect(doorBetween([await projected()],[350,250],[400,250])).toBe(false);
  await run('edit',{opening_grade:null},true);
  expect(await read(true)).toMatchObject({movement_blocking:true,light_blocking:true,opening:null,door_swing:-90});
  await run('edit',{locked:true},true);
  await expect(run('edit',{door_swing:90},true)).rejects.toThrow(/låst/);
  await expect(run('edit',{movement_blocking:false},true)).rejects.toThrow();
  await run('duplicate',{new_id:id(17)},true);
  expect((await query('select door_swing from campaign_map_objects where id=$1',[id(17)]))[0].door_swing).toBe(-90);
  await db.exec('create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select false$$;set role authenticated');
  await expect(run('place_door',args,false,id(20))).rejects.toThrow();
 }finally{await db.close()}
},30000);
