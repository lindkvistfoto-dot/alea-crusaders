import {it,expect} from 'vitest';
import {hiddenWallDB} from './fixtures/hidden-wall.mjs';
import {id} from './fixtures/icarus-db.mjs';
import {concealedTemplate,doorStyle} from '../features/map/door-geometry.js';
import {wallPassages,throughWalls} from '../features/map/wall-passages.js';
import {adventureCombatTerrain} from '../features/map/adventure-combat-terrain.js';
import {adventureGrid,adventureRoute} from '../features/map/adventure-hex-prepared.js';
import {blockers,unobstructedDistance} from '../features/map/kartakademin-geometry.js';
import {createMask,isFree} from '../features/map/kartakademin-mask.js';

const map={id:id(1),width:900,height:600};
const wall={movement:true,light:true,sight:true,closed:true,points:[[110,0],[130,0],[130,600],[110,600]]};
const strip={...wall,closed:false,points:[[120,0],[120,600]],face:[[125,0],[125,600]]};
const config={geometry:[wall,strip],pixelsPerMeter:20,lights:[],freeSight:{width:180,height:120,
  runs:Array.from({length:44},(_,i)=>[[180*i,22],[180*i+26,24]]).flat()}};
const door={x:120,y:120,rotation:90,scale_factor:1,live:false,opening:{grade:-1},secret_door:true,
  player_visible:true,movement_blocking:false,light_blocking:false,object_definition:{width_m:1,depth_m:.12}};
const projected=(rows,mode,source=config)=>throughWalls(map,source,wallPassages(rows,o=>o.object_definition),mode);
const mask=cfg=>createMask(map.width,map.height,cfg.freeSight);
const ray=(cfg,y)=>unobstructedDistance([80,y],1,0,90,blockers(cfg.geometry,'light'),mask(cfg));
const step=rows=>adventureCombatTerrain(map,config,rows).step(1,4,2,4);

it('cuts only the revealed opening, keeping a solid jamb and independent light and movement',()=>{
  const saved=structuredClone(config);
  for(const closed of [{secret_door:false},{player_visible:false},{opening:null},{opening:{grade:0}},{opening:{grade:3}}]){
    const rows=[{...door,...closed}];
    expect(projected(rows,'light')).toBe(config);
    expect(step(rows)).toBe(false);
  }
  expect(step([{...door,live:true}])).toBe(false);
  expect(step([{...door,passage_depth_m:.5}])).toBe(false);
  const ajar=[{...door,movement_blocking:true}];
  expect(step(ajar)).toBe(false);
  expect(ray(projected(ajar,'light'),120)).toBe(90);
  const opened=projected([door],'light');
  expect(ray(opened,120)).toBe(90);
  expect(ray(opened,145)).toBeCloseTo(30);
  expect(opened.geometry.filter(g=>g.face)[0].face[1][1]).toBeCloseTo(110);
  expect(step([door])).toBe(true);
  expect(step([door,{...door,secret_door:false,movement_blocking:true}])).toBe(false);
  const grid=adventureGrid(map,projected([door],'movement'));
  const route=adventureRoute(map,grid,{q:1,r:4},{q:2,r:4},new Set(),()=>false,1,()=>[[2,4]],()=>0);
  expect(route.next().value).toHaveLength(1);
  const two=projected([door,{...door,y:180}],'light');
  expect(ray(two,180)).toBe(90);
  expect(ray(two,120)).toBe(90);
  expect(ray(two,150)).toBeLessThan(90);
  expect(config).toEqual(saved);
});

it('aligns the rotated floor with the frame, independent of swing and hinge side',()=>{
  const source={...config,geometry:[],freeSight:{...config.freeSight,runs:[[0,1]]}};
  for(const rotation of [0,30,45,79,90,140,180,210,270,314,359]){
    const angle=rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const floor=mask(projected([{...door,rotation,door_swing:-90}],'light',source));
    for(let x=-22.5;x<=22.5;x+=5)for(let y=-22.5;y<=22.5;y+=5){
      expect(isFree(floor,[120+x,120+y])).toBe(Math.abs(x*c+y*s)<=10&&Math.abs(-x*s+y*c)<=15);
    }
  }
});

it('uses the same physical aperture for server routes, the player light mask and live objects',async()=>{
  const db=await hiddenWallDB(),key=id(16),m=map.id;
  try{
    const q=async(sql,v=[])=> (await db.query(sql,v)).rows;
    const run=async(action,v,live=false,k=key)=>(await q('select edit_living_map_object($1,$2,$3,$4,$5) id',[m,live,action,k,v]))[0].id;
    const state=async(k=key)=>(await q('select * from campaign_map_objects where id=$1',[k]))[0];
    const player=async()=>(await q('select read_campaign_map_academy_player($1) cfg',[m]))[0].cfg;
    const objects=async()=>(await q('select read_adventure_player_objects($1) rows',[m]))[0].rows;
    const edge=async()=>(await q('select private.air_edge(private.air_ground_for(m),1,4,2,4) ok from campaign_maps m'))[0].ok;
    const route=()=>q("select private.adventure_check_path(m,f,'[[2,4]]') from campaign_maps m cross join adventure_map_figures f");
    await db.exec(`delete from campaign_map_objects;update adventure_map_figures set q=1,r=4;
      insert into campaign_map_areas values ('${m}','${m}','${m}','rect','{"x":0,"y":0,"width":900,"height":600}');
      insert into campaign_location_state values ('${m}','${m}','explored');`);
    await q('update campaign_map_academy set configuration=$1',[config]);
    const [wicket,hatch]=await q("select id,footprint from arcane_object_definitions where object_key in ('map-door-wicket','map-door-hatch') order by object_key desc");
    expect([wicket,hatch].map(doorStyle)).toEqual(['wicket','hatch']);
    expect([wicket,hatch].every(concealedTemplate)).toBe(true);
    await run('place',{definition:hatch.id,x:120,y:120},false,id(18));
    expect(await state(id(18))).toMatchObject({secret_door:true,player_visible:false});
    await run('remove',{},false,id(18));
    await run('place_door',{definition:wicket.id,x:120,y:120,rotation:90,scale_factor:1/.85,player_visible:true});
    expect(await state()).toMatchObject({secret_door:true,player_visible:false});
    expect(await objects()).toEqual([]);
    await run('edit',{player_visible:true});
    expect(await edge()).toBe(false);
    await expect(route()).rejects.toThrow(/blockerad/);
    expect(ray(await player(),120)).toBeLessThan(90);
    await run('edit',{opening_grade:-1,door_swing:-69});
    expect(await edge()).toBe(false);
    expect(ray(await player(),120)).toBe(90);
    await run('edit',{opening_grade:-1,door_swing:90});
    expect(await edge()).toBe(true);
    await route();
    expect((await objects())[0]).toMatchObject({opened:true,passage_depth_m:1.5,definition:{door_style:'wicket'}});
    expect((await objects())[0]).not.toHaveProperty('secret_door');
    expect((await q('select read_open_spell_objects($1) rows',[m]))[0].rows[0].passage_depth).toBe(30);
    expect(ray(await player(),150)).toBeLessThan(90);
    for(const rotation of [0,31,45,103,230,270,359]){
      await run('edit',{rotation});
      const [dbFloor]=await q("select private.passage_config(map_id,configuration,'movement') cfg from campaign_map_academy");
      const browser=projected([{...door,rotation}],'movement');
      expect(dbFloor.cfg.freeSight.runs).toEqual(browser.freeSight.runs);
      expect(dbFloor.cfg.geometry).toHaveLength(browser.geometry.length);
    }
    await run('edit',{rotation:90});
    await q("insert into combat_hexes values ($1,2,4,'blocked','')",[m]);
    await expect(q("select private.icarus_step(c,2,2,4,false) from combatants c")).rejects.toThrow(/blockerad/);
    await q("delete from combat_hexes");
    await run('edit',{passage_depth_m:.5});
    expect(await edge()).toBe(false);
    await run('edit',{passage_depth_m:2});
    const twin=await run('duplicate',{new_id:id(19)});
    expect(+(await state(twin)).passage_depth_m).toBe(2);
    await run('remove',{},false,twin);
    await run('edit',{locked:true});
    await expect(run('edit',{passage_depth_m:4})).rejects.toThrow(/olåst/);
    await run('edit',{player_visible:false},true);
    expect(await objects()).toEqual([]);
    expect(await edge()).toBe(false);
    expect(ray(await player(),120)).toBeLessThan(90);
    expect((await state()).player_visible).toBe(true);
    const live=await run('edit',{player_visible:true},true);
    expect(+(await state(live)).passage_depth_m).toBe(2);
    expect(await edge()).toBe(true);
    await q('insert into campaign_map_areas values ($1,$1,$2,$3,$4)',[m,id(30),'rect',{x:130,y:0,width:400,height:600}]);
    expect(isFree(mask(await player()),[120,120])).toBe(true);
    expect(isFree(mask(await player()),[145,120])).toBe(false);
    await run('edit',{opening_grade:null,door_swing:90},true,live);
    expect(await edge()).toBe(false);
    expect(isFree(mask(await player()),[120,120])).toBe(false);
    expect((await q('select configuration from campaign_map_academy'))[0].configuration).toEqual(config);

    // The ÖPPNA resolution must use the same opening, including on the live copy.
    await q('update combatants set q=1,r=4');
    await run('edit',{opening_grade:0},true,live);
    const target=(await q('select read_open_spell_objects($1) rows',[m]))[0].rows[0];
    const cast=(await q('select resolve_open_spell($1,$2,$3,$4,null) data',
      [id(8),key,target.version,{roll:2,success:true}]))[0].data;
    expect(cast.opening.outcome).toBe('plain');
    expect(await edge()).toBe(true);
    expect(isFree(mask(await player()),[120,120])).toBe(true);

    // Check a figure actually standing halfway through a thick wall.
    const thick={...config,geometry:[{...wall,points:[[103,0],[139,0],[139,600],[103,600]]}]};
    await q('update campaign_map_academy set configuration=$1',[thick]);
    await q('update adventure_map_figures set q=2,r=4');
    await run('edit',{opening_grade:0},true,live);
    await expect(q('update adventure_map_figures set q=1,r=4')).rejects.toThrow(/blockerad/);
  }finally{await db.close();}
},30000);
