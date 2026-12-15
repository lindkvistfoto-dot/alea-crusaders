import {expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {initializePreparedBattle} from './fixtures/prepared-battle-db.mjs';

it('shares only the selected prepared background and preserves discovery, figures and meetings',async()=>{
  const db=new PGlite();
  const ids=Object.fromEntries(['campaign','overview','detail','session','hero','gm','monster','marker'].map(key=>[key,crypto.randomUUID()]));
  const {campaign,session,detail,overview,hero,monster}=ids;
  const query=(sql,params)=>db.query(sql,params).then(r=>r.rows);
  const share=(map=detail)=>query('select share_prepared_battle_background($1,$2,$3)',[campaign,session,map]);
  const plan=map=>query('select adventure_raster_plan($1) as plan',[map]).then(rows=>rows[0].plan.areas);
  const figures=[{id:crypto.randomUUID(),kind:'character',source_id:hero,q:3,r:4,player_visible:true},
    {id:crypto.randomUUID(),kind:'monster',source_id:monster,q:4,r:4,player_visible:false}];
  try{
    await initializePreparedBattle(db,ids);
    await query('select save_adventure_battle_preparation_for_map($1,$2,$3,0,$4)',[campaign,session,detail,JSON.stringify(figures)]);
    await expect(share()).rejects.toThrow(/aktuell/);
    await db.exec('reset role');
    await query('update campaign_map_settings set active_map_id=$1',[detail]);
    await query("insert into campaign_map_areas values($1,$2,$3,$1,'rect','{\"x\":0,\"y\":0,\"width\":20,\"height\":20}',0)",[ids.marker,campaign,overview]);
    await query("insert into campaign_location_state(campaign_id,location_id,status) values($1,$2,'unknown')",[campaign,ids.marker]);
    await query('select reveal_campaign_map($1)',[detail]);
    expect(await query('select fully_revealed from campaign_maps where id=$1',[detail])).toEqual([{fully_revealed:false}]);
    expect(await plan(detail)).toEqual([]);
    const other=await plan(overview);
    await db.exec("set role authenticated; set fixture.gm=''");
    await expect(share()).rejects.toThrow(/Endast SL/);
    await expect(plan(detail)).rejects.toThrow();
    await db.exec("set fixture.gm='"+campaign+"'");
    await share();await share();
    await db.exec('reset role');
    expect(await plan(detail)).toEqual([{shape_type:'rect',shape_data:{x:0,y:0,width:320,height:320},explored:true,status:'explored'}]);
    await query('select reveal_campaign_map($1)',[detail]);
    expect(await query('select fully_revealed from campaign_maps where id=$1',[detail])).toEqual([{fully_revealed:false}]);
    expect(await plan(overview)).toEqual(other);
    expect(await query('select status from campaign_location_state')).toEqual([{status:'unknown'}]);
    expect(await query('select figures,revision from private.adventure_battle_preparations')).toEqual([{figures,revision:1}]);
    expect(await query('select fully_revealed from campaign_maps where id=$1',[overview])).toEqual([{fully_revealed:false}]);
    const room=crypto.randomUUID();
    await query("insert into campaign_map_areas values($1,$2,$3,$1,'rect','{\"x\":0,\"y\":0,\"width\":12,\"height\":12}',0)",[room,campaign,detail]);
    await query("insert into campaign_location_state(campaign_id,location_id,status) values($1,$2,'unknown')",[campaign,room]);
    await share();
    expect((await plan(detail)).map(area=>area.status)).toEqual(['unknown']);
    expect(await query('select status from campaign_location_state where location_id=$1',[room])).toEqual([{status:'unknown'}]);
    await query('delete from campaign_map_areas where id=$1',[room]);
    await query('update campaign_map_settings set active_map_id=$1',[overview]);
    expect(await plan(detail)).toEqual([]);
    await query('update campaign_map_settings set active_map_id=$1',[detail]);
    await query("update game_sessions set status='completed' where id=$1",[session]);
    expect(await plan(detail)).toEqual([]);
  }finally{await db.close();}
},20000);
