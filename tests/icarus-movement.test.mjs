import {it,expect} from 'vitest';
import {icarusDB,id} from './fixtures/icarus-db.mjs';
it('locks the same passage, landing, expiry and solid edge rules on the adventure RPC',async()=>{
 const db=await icarusDB(),f=id(1),a=id(2);
 const rows=async(text,args=[])=>(await db.query(text,args)).rows;
 const path=[{q:4,r:5},{q:5,r:5}];
 const move=(steps=path)=>rows('select move_adventure_combatant($1,3,5,8,$2) m',[a,JSON.stringify(steps)]);
 const edges=async()=>(await rows('select adventure_movement_edges($1) e',[a]))[0].e;
 const denied=()=>expect(move()).rejects.toThrow(/blockerad/);
 try{
  for(const [tile,effect] of [['air-floor','spell_luftvag'],['air-roof','spell_flyga']]){
   await db.exec('begin');
   await rows("insert into combat_hexes values ($1,4,5,'blocked',$2)",[f,tile]);
   await db.exec('savepoint ground');
   await denied();await db.exec('rollback to ground');
   await rows("insert into combatant_effects select $1,$2,id,'active',1,2,null,null from rule_effects where code=$3",[f,a,effect]);
   await db.exec('savepoint air');
   await expect(move(path.slice(0,1))).rejects.toThrow(/blockerad/);await db.exec('rollback to air');
   for(const change of [
    "update combatant_effects set expires_at=now()-interval '1 second'",
    "update combatant_effects set expires_round=1","update combatant_effects set applied_round=3",
    "update combatant_effects set status='removed'","update rule_effects set active=false",
    `update combatants set state='{"footprint":{"shape":"line2","facing":1}}';
     insert into combat_hexes values ('${f}',5,6,'blocked','air-roof')`,
    `update campaign_map_academy set configuration='{"freeSight":{"width":90,"height":60,"runs":[[0,1]]}}'`,
    "update combat_hexes set notes='wall'","update combat_hexes set notes='' ",
    "insert into combat_battlefield_objects values ('"+f+"',4,4,'{}',1,'[{\"q\":1,\"r\":0}]')"
   ]){
    await db.exec(change);await denied();await db.exec('rollback to air');
   }
   await db.exec("create or replace function auth.uid() returns uuid language sql as $$select null::uuid$$");
   await expect(edges()).rejects.toThrow(/Inte din tur/);await db.exec('rollback to air');
   expect(await rows('select * from wakes')).toEqual([{fight:f}]);
   await expect(move([{...path[0],expected_cost:1},path[1]])).rejects.toThrow(/Kostnaden/);await db.exec('rollback to air');
   await expect(move([{...path[0],overflight:false},path[1]])).rejects.toThrow(/Flygstatus/);await db.exec('rollback to air');
   expect(await edges()).toContainEqual([3,5,4,5]);
   await db.exec("update campaign_maps set fully_revealed=false");
   // Both endpoints are visible, but even a thin intervening room
   // boundary must suppress the step, as in the actual player command.
   expect(await edges()).toContainEqual([3,5,4,5]);
   await db.exec(`insert into campaign_map_areas values
     ('${f}','${f}',null,'rect','{"x":350,"y":220,"width":2,"height":60}')`);
   expect(await edges()).not.toContainEqual([3,5,4,5]);
   await db.exec('rollback to air');
   await db.exec(`update campaign_map_academy set configuration='{"geometry":[{"points":[[340,220],[340,270]],"movement":true,"closed":false}]}'`);
   expect(await edges()).not.toContainEqual([3,5,4,5]);await denied();await db.exec('rollback to air');
   await db.exec(`insert into arcane_object_definitions values ('${f}',.2,1);
    insert into campaign_map_objects values ('${f}',340,250,0,1,'${f}',false,true)`);
   expect(await edges()).not.toContainEqual([3,5,4,5]);await denied();
   await db.exec('rollback to air');
   expect((await move())[0].m).toMatchObject({q:5,r:5,spent:2,movement_remaining:6});
   expect(await rows('select q,r from adventure_map_figures')).toEqual([{q:5,r:5}]);
   expect(await rows('select * from walked')).toEqual([]);
   await db.exec('rollback');
  }
  // The separate LIVE battle board must not move the exploration token.
  await db.exec(`update combat_instances set settings='{"origin":"adventure","position_scope":"battle"}';
    update adventure_map_figures set q=12,r=8;`);
  expect((await move())[0].m).toMatchObject({q:5,r:5,spent:2,movement_remaining:6});
  expect(await rows('select * from walked')).toEqual([{steps:2}]);
  expect(await rows('select q,r from adventure_map_figures')).toEqual([{q:12,r:8}]);
 }finally{await db.close();}
},30000);
