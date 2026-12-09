import {initializePreparedBattle} from './fixtures/prepared-battle-db.mjs';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';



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
    await initializePreparedBattle(db,{campaign,overview,detail,session,hero,gm,monster,marker});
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
  }finally{await db.close();}
},15000);
