import {it,expect} from 'vitest';
import {doorBetween,touchable} from '../features/map/open-spell.js';
import {openingKind} from '../features/map/room-objects.js';
import {openingDB} from './fixtures/living-objects.mjs';
import {id} from './fixtures/icarus-db.mjs';

it('Öppna only modifies an authorised, in-range live lock. Seals resist, copies keep separate state and retries are idempotent',async()=>{
 const db=await openingDB(),f=id(1);
 const rows=async(text,args=[])=>(await db.query(text,args)).rows;
 const refresh=async()=>(await rows('select read_open_spell_objects($1) data',[f]))[0].data;
 const cast=async(object,die,extra={})=>(await rows('select resolve_open_spell($1,$2,$3,$4,$5) data',
   [id(8),object.id,object.version,JSON.stringify({roll:2,success:true,...extra}),die]))[0].data;
 const reset=()=>db.exec("update combat_actions set status='resolving',result=null");
 try{
  const [door,box]=await refresh();
  expect(door).toMatchObject({kind:'door',sealed:true,opened:false,q:4,r:5});
  expect(box.kind).toBe('chest');
  expect(door).not.toHaveProperty('grade');
  expect((await cast(box,null)).opening.outcome).toBe('stale');
  await reset();
  await db.exec('update campaign_maps set fully_revealed=false');
  expect(await refresh()).toEqual([]);
  await db.exec('update campaign_maps set fully_revealed=true;update campaign_map_objects set player_visible=false');
  expect(await refresh()).toEqual([]);
  await db.exec('update campaign_map_objects set player_visible=true');
  await db.exec('create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select false$$;set role authenticated');
  await expect(cast(door,1)).rejects.toThrow();
  await db.exec('reset role;create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select true$$');
  expect((await cast(door,null,{success:false})).opening.outcome).toBe('miss');await reset();
  expect((await cast(door,null,{blocked_by_beskyddare:true})).opening.outcome).toBe('blocked');await reset();
  await expect(cast(door,null)).rejects.toThrow(/Motståndsslag/);
  expect((await cast(door,10)).opening.outcome).toBe('hold');
  expect((await cast(door,1)).opening.outcome).toBe('hold');
  expect(await rows('select id from campaign_map_objects where live')).toEqual([]);
  await reset();
  const outcome=await cast(door,9);
  expect(outcome).toMatchObject({effect_applied:true,opening:{outcome:'break',die:9}});
  expect(await cast(door,12)).toEqual(outcome);
  expect((await refresh())[0]).toMatchObject({id:door.id,opened:true,sealed:false});
  expect(await rows('select live,locked,earth_blocked,movement_blocking,light_blocking from campaign_map_objects where object_definition_id=$1 order by live',[f]))
   .toEqual([false,true].map(live=>({live,locked:true,earth_blocked:!live,movement_blocking:!live,light_blocking:!live})));
  await reset();expect((await cast(door,1)).opening.outcome).toBe('stale');
  await reset();await db.exec('update combatants set q=5');
  const current=(await refresh())[1];
  expect((await cast(current,null)).opening.outcome).toBe('plain');
  expect(await rows('select movement_blocking from campaign_map_objects where live and prepared_id=$1',[box.id])).toEqual([{movement_blocking:true}]);
  expect(await rows('select count(*)::int n from combat_log')).toEqual([{n:7}]);
  await rows(`select edit_living_map_object($1,true,'edit',$2,'{"opening_grade":2}')`,[f,door.id]);
  await reset();
  expect((await cast(door,1)).opening.outcome).toBe('stale');
  expect((await refresh())[0].sealed).toBe(true);
  await rows(`select edit_living_map_object($1,true,'edit',$2,'{"opening_grade":null}')`,[f,door.id]);
  expect(await refresh()).toHaveLength(1);
  expect(await rows('select locked,opening,earth_blocked,movement_blocking,light_blocking from campaign_map_objects where live and prepared_id=$1',[door.id]))
   .toEqual([{locked:true,opening:null,earth_blocked:false,movement_blocking:false,light_blocking:false}]);
 }finally{await db.close()}
},30000);

it('uses all six neighbours, every footprint cell, and the actual angle of a closed door',()=>{
 const around=[{q:0,r:0},{q:1,r:0},{q:1,r:-1},{q:0,r:-1},{q:-1,r:0},{q:-1,r:1},{q:0,r:1}];
 const far={q:1,r:1},rows=[...around,far,{q:0,r:0,opened:true}];
 expect(touchable(rows,[around[0]])).toEqual(around);
 expect(touchable(rows,around.slice(0,2))).toEqual([...around,far]);
 const door={kind:'door',width:20,depth:2,rotation:90,x:10,y:15};
 expect(doorBetween([door],[0,20],[30,20])).toBe(true);
 expect(doorBetween([door],[0,30],[30,30])).toBe(false);
 expect(doorBetween([{...door,opened:true}],[0,20],[30,20])).toBe(false);
 expect(doorBetween([{...door,kind:'chest'}],[0,20],[30,20])).toBe(false);
 expect(openingKind({name:'Förstärkt trädörr'})).toBe('door');
 expect(openingKind({name:'Träkista, stängd'})).toBe('chest');
 expect(openingKind({name:'Låda'})).toBe('chest');
 expect(openingKind({name:'Stenvägg',locked:true})).toBeNull();
});
