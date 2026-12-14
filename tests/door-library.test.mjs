import {it,expect} from 'vitest';
import {doorLibraryDB} from './fixtures/door-library.mjs';
import {id} from './fixtures/icarus-db.mjs';
import {doorEnds,doorLeaves,doorStyle,doorPanels} from '../features/map/door-geometry.js';
import {doorBetween,touchable} from '../features/map/open-spell.js';

it('keeps mirrored leaves on their own hinges in both directions at every bearing',()=>{
  const base={x:170,y:240,width:100,depth:8,opened:true,kind:'door',door_style:'stone-double'};
  expect(doorPanels(100,true)).toEqual([
    {width:50,sign:1,center:-25,hinge:-50},{width:50,sign:-1,center:25,hinge:50}
  ]);
  for(let rotation=0;rotation<360;rotation+=5){
    for(const angle of [1,-27,62,-90,90]){
      const frame={...base,rotation,door_swing:angle};
      const leaves=doorLeaves(frame);
      const ends=doorEnds(frame,frame.width);
      for(const [i,leaf] of leaves.entries()){
        const [pivot]=doorEnds(leaf,leaf.width);
        expect(pivot[0]).toBeCloseTo(ends[i][0]);
        expect(pivot[1]).toBeCloseTo(ends[i][1]);
      }
    }
  }
  const door={...base,rotation:0,door_swing:90};
  expect(doorBetween([door],[170,210],[170,300])).toBe(false);
  expect(doorBetween([door],[100,270],[140,270])).toBe(true);
  expect(doorBetween([door],[200,270],[260,270])).toBe(true);
  expect(doorBetween([{...door,opened:false}],[170,210],[170,300])).toBe(true);
  expect(doorStyle({name:'Förstärkt trädörr'})).toBe('reinforced');
  expect(doorStyle({name:'Dubbel stendörr'})).toBeNull(); // custom art
});

it('seeds the six styles, respects iron and seals, and sizes the gap between both leaves',async()=>{
  const db=await doorLibraryDB(),map=id(1);
  try{
    const defs=(await db.query("select id,footprint from arcane_object_definitions where object_type='door'")).rows;
    expect(defs.map(doorStyle).sort()).toEqual(['iron','iron-double','stone','stone-double','wood','wood-double']);
    for(const [i,d] of defs.entries()){
      const key=id(30+i);
      const run=(action,v)=>db.query('select edit_living_map_object($1,false,$2,$3,$4)',[map,action,key,v]);
      const row=async()=> (await db.query('select * from campaign_map_objects where id=$1',[key])).rows[0];
      const iron=doorStyle(d).startsWith('iron');
      await run('place_door',{definition:d.id,x:310,y:220,rotation:41,scale_factor:1});
      expect(await row()).toMatchObject({secret_door:false,player_visible:true,earth_blocked:iron,movement_blocking:true,light_blocking:true});
      await run('edit',{opening_grade:3});
      expect((await row()).earth_blocked).toBe(true);
      await run('edit',{opening_grade:0});
      expect((await row()).earth_blocked).toBe(iron);
      if(doorStyle(d).endsWith('double')){
        await run('edit',{opening_grade:-1,door_swing:-29});
        expect(await row()).toMatchObject({movement_blocking:true,light_blocking:false});
        await run('edit',{opening_grade:-1,door_swing:-61});
        expect(await row()).toMatchObject({movement_blocking:false,light_blocking:false});
      }
    }
  }finally{await db.close();}
});

it('keeps the secret out of the player map and ÖPPNA until the GM reveals it, even on a fully explored map',async()=>{
  const db=await doorLibraryDB(),f=id(1),key=id(16);
  try{
    const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
    const run=async(action,v,live=false,k=key)=>(await q('select edit_living_map_object($1,$2,$3,$4,$5) id',[f,live,action,k,v]))[0].id;
    const state=async(live=false)=>(await q('select * from campaign_map_objects where live=$1 and coalesce(prepared_id,id)=$2',[live,key]))[0];
    const visible=async fn=>(await q('select '+fn+'($1) data',[f]))[0].data.filter(x=>+x.x===375&&+x.y===251);
    const player=()=>visible('read_adventure_player_objects'),combat=()=>visible('read_open_spell_objects');
    const [def]=await q("select id from arcane_object_definitions where object_key='map-door-iron-double'");
    const placement={definition:def.id,x:375,y:251,rotation:90,scale_factor:1,secret_door:true,player_visible:true};
    await expect(run('edit',{secret_door:true},false,id(5))).rejects.toThrow(/lönndörr/);
    await run('place_door',placement);
    await run('edit',{opening_grade:0});
    await run('edit',{door_swing:-90});
    await run('edit',{locked:true});
    const before=await state();
    expect(before).toMatchObject({player_visible:false,secret_door:true,door_swing:-90,earth_blocked:true,movement_blocking:true,light_blocking:true});
    expect(await player()).toEqual([]);
    expect(await combat()).toEqual([]);
    const twin=await run('duplicate',{new_id:id(19)});
    expect((await q('select * from campaign_map_objects where id=$1',[twin]))[0]).toMatchObject({secret_door:true,player_visible:false,door_swing:-90});
    await run('edit',{player_visible:true},true);
    expect((await state()).player_visible).toBe(false);
    expect(await state(true)).toMatchObject({secret_door:true,player_visible:true,door_swing:-90,locked:true,opening:before.opening,movement_blocking:true});
    const [shown]=await player(),[target]=await combat();
    expect(shown).toMatchObject({opened:false,definition:{door_style:'iron-double'}});
    expect(target).toMatchObject({id:key,door_style:'iron-double',opened:false,unlocked:false});
    for(const o of [shown,target])for(const field of ['secret_door','opening','grade'])expect(o).not.toHaveProperty(field);
    expect(touchable([target],[{q:3,r:5}])).toHaveLength(1);
    await run('edit',{player_visible:false},true);
    expect(await player()).toEqual([]);
    expect(await combat()).toEqual([]);
    const cast=async()=>(await q('select resolve_open_spell($1,$2,$3,$4,null) data',[id(8),key,target.version,{roll:2,success:true}]))[0].data.opening.outcome;
    expect(await cast()).toBe('stale');
    expect((await state(true)).opening.grade).toBe(0);
    await run('edit',{player_visible:true},true);
    await q("update combat_actions set status='resolving',result=null where id=$1",[id(8)]);
    expect(await cast()).toBe('plain');
    expect(await state(true)).toMatchObject({door_swing:-90,movement_blocking:false,light_blocking:false});
    await run('edit',{secret_door:true},false,id(3));
    expect((await q('select player_visible from campaign_map_objects where id=$1',[id(3)]))[0].player_visible).toBe(false);
    await db.exec('create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select false$$;');
    await expect(run('edit',{player_visible:true},true)).rejects.toThrow();
  }finally{await db.close();}
});
