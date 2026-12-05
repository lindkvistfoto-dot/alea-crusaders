import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {parseEntranceCells} from '../features/map/adventure-detail-maps.js';

const sql=readFileSync(new URL('../supabase/migrations/20261205214500_adventure_detail_maps.sql',import.meta.url),'utf8');

it('accepts multiple calibrated-coordinate slots without duplicates or decimals',()=>{
 expect(parseEntranceCells('3,4\n-2, 5; 2,6')).toEqual([[3,4],[-2,5],[2,6]]);
 for(const input of ['', '1,2.1', '1,2;01,2','1e2,3'])expect(()=>parseEntranceCells(input)).toThrow();
});

it('carries the same group into detail and out; rolls back invalid arrivals and bars simultaneous open fights',async()=>{
 const db=new PGlite();
 const [c,o,d,other,external,extmap,s,hero,friend,f1,f2,enemy,b1,b2,newFight]=Array.from({length:15},()=>crypto.randomUUID());
 const read=(query,args)=>db.query(query,args).then(x=>x.rows);
 const save=(dest,cells,parent=o)=>read('select save_adventure_detail_link($1,$2,$3,$4)',[c,parent,dest,JSON.stringify(cells)]);
 const go=(from,to)=>read('select * from travel_adventure_detail_map($1,$2,$3,$4)',[c,s,from,to]);
 const party=()=>read('select id,map_id,q,r from adventure_map_figures where character_id is not null order by id');
 const current=()=>read('select active_map_id from campaign_map_settings');
 const portraitDrop=(id,character,map,q,r)=>read(
  'insert into adventure_map_figures values($1,$2,$3,$4,$5,$6,$7,true) '+
  'on conflict(session_id,character_id) do update set map_id=excluded.map_id,q=excluded.q,r=excluded.r returning id',
  [id,s,map,character,c,q,r]);
 const fight=(id,map,status='active')=>read("insert into combat_instances values($1,$2,$3,$4,$5,'{\"origin\":\"adventure\"}')",[id,c,s,map,status]);
 try{
  await db.exec(`
   create role authenticated;create role anon;create schema private;
   create table campaign_maps(id uuid primary key,campaign_id uuid,player_visible boolean default false,unique(id,campaign_id));
   create table campaign_map_settings(campaign_id uuid primary key,active_map_id uuid);
   create table game_sessions(id uuid primary key,campaign_id uuid,status text);
   create table characters(id uuid primary key,campaign_id uuid,is_npc bool);
   create table adventure_map_figures(id uuid primary key,session_id uuid,map_id uuid,character_id uuid,
     campaign_id uuid,q int,r int,player_visible bool,unique(session_id,character_id),unique(session_id,map_id,q,r));
   create table combat_instances(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,status text,settings jsonb);
   create table combatants(combat_id uuid,source_type text,source_id uuid,source_instance_key text);
   create table gatherings(map_id uuid);
   create function private.is_admin() returns bool language sql as 'select false';
   create function private.is_campaign_gm(uuid) returns bool language sql as 'select current_setting(''test.role'',true)=''gm''';
   create function private.adventure_check_path(campaign_maps,adventure_map_figures,jsonb) returns void language plpgsql as
     'begin if $3 @> ''[[98,6]]''::jsonb then raise exception ''Hex blockerad''; end if; end';
   create function private.adventure_figure_discovered(uuid,uuid,int,int) returns bool language sql as
     'select $3 <> 99 and exists(select from public.campaign_maps m where m.id=$1 and m.player_visible)';
   create function private.send_session_gather(uuid,uuid,text,uuid,uuid) returns uuid language sql as
     'insert into public.gatherings values($4) returning $5';
   create function public.set_shared_current_map(c uuid,target uuid)
   returns table(campaign_id uuid,active_map_id uuid)
   language sql as 'update public.campaign_maps set player_visible=true where id=target;
                   update public.campaign_map_settings set active_map_id=target where campaign_id=c returning campaign_id,active_map_id';
   insert into campaign_maps(id,campaign_id,player_visible) values
     ('${o}','${c}',true),('${d}','${c}',false),('${other}','${c}',false),('${extmap}','${external}',false);
   insert into campaign_map_settings values('${c}','${o}');
   insert into game_sessions values('${s}','${c}','active');
   insert into characters values('${hero}','${c}',false),('${friend}','${c}',false);
   insert into adventure_map_figures values
    ('${f1}','${s}','${o}','${hero}','${c}',8,6,true),('${f2}','${s}','${o}','${friend}','${c}',9,6,true),
    ('${enemy}','${s}','${d}',null,'${c}',2,4,false);
   create function check_test_destination() returns trigger language plpgsql as
    'begin perform private.adventure_check_path(null,new,jsonb_build_array(jsonb_build_array(new.q,new.r)));return new;end';
   create trigger fixture_position before update of q,r,map_id on adventure_map_figures
    for each row execute function check_test_destination();
  `);
  await db.exec(sql);
  await db.exec("set test.role='gm'");
  await expect(save(extmap,[[3,4]])).rejects.toThrow();
  await expect(save(d,[[98,6]])).rejects.toThrow(/blockerad/);
  const original=await party();
  // No portal or entry hexes configured: the same upsert the portrait uses still works.
  expect(await portraitDrop(crypto.randomUUID(),hero,d,3,4)).toEqual([{id:f1}]);
  expect(await current()).toEqual([{active_map_id:o}]);
  expect(await portraitDrop(crypto.randomUUID(),hero,o,8,6)).toEqual([{id:f1}]);
  expect(await party()).toEqual(original);
  await save(d,[[2,4],[3,4]]);
  await expect(go(o,d)).rejects.toThrow(/inte tillräckligt/);
  expect(await party()).toEqual(original);
  expect(await current()).toEqual([{active_map_id:o}]);
  await save(d,[[3,4],[99,4]]);
  await expect(go(o,d)).rejects.toThrow(/inte utforskad/);
  expect(await party()).toEqual(original);
  expect(await read('select player_visible from campaign_maps where id=$1',[d])).toEqual([{player_visible:false}]);
  await save(d,[[2,4],[3,4],[4,4]]);
  await save(other,[[11,6],[12,6]]);
  await expect(save(other,[[11,6]],d)).rejects.toThrow(/bara höra/);

  await db.exec("set role authenticated;set test.role='player'");
  expect(await read('select * from adventure_detail_links_for_sl($1)',[c])).toEqual([]);
  await expect(go(o,d)).rejects.toThrow(/Endast SL/);
  await expect(save(d,[[8,5],[8,6]])).rejects.toThrow(/Endast SL/);
  await db.exec("reset role;set test.role='gm'");
  expect(await go(o,d)).toEqual([{campaign_id:c,active_map_id:d}]);
  expect((await party()).map(x=>[x.id,x.map_id,x.q])).toEqual([[original[0].id,d,3],[original[1].id,d,4]]);
  expect(await read('select map_id,q,player_visible from adventure_map_figures where id=$1',[enemy]))
   .toEqual([{map_id:d,q:2,player_visible:false}]);
  await expect(go(o,d)).rejects.toThrow(/ändrats/);
  await fight(b1,d);
  await read("insert into combatants values($1,'character',$2,$3)",[b1,hero,f1]);
  await expect(portraitDrop(crypto.randomUUID(),hero,o,8,6)).rejects.toThrow(/med i en öppen strid/);
  await expect(fight(b2,o)).rejects.toThrow(/redan en öppen strid/);
  await read("update combat_instances set status='paused' where id=$1",[b1]);
  await expect(go(d,o)).rejects.toThrow(/Avsluta den öppna striden/);
  await expect(fight(b2,o)).rejects.toThrow(/redan en öppen strid/);
  await expect(portraitDrop(crypto.randomUUID(),hero,o,8,6)).rejects.toThrow(/med i en öppen strid/);
  await read("update combat_instances set status='active' where id=$1",[b1]);
  await read("update combat_instances set status='paused' where id=$1",[b1]);
  await read("insert into combatants values($1,'character',$2,$3)",[b1,friend,crypto.randomUUID()]);
  await expect(read("update combat_instances set status='active' where id=$1",[b1])).rejects.toThrow(/rollpersoner saknas/);
  await read("update combat_instances set status='completed' where id=$1",[b1]);
  const startCell=(await party()).find(row=>row.id===f1);
  expect(await portraitDrop(crypto.randomUUID(),hero,o,8,6)).toEqual([{id:f1}]);
  expect(await portraitDrop(crypto.randomUUID(),hero,d,startCell.q,startCell.r)).toEqual([{id:f1}]);
  await go(d,o);
  expect(await party()).toEqual(original);
  await go(o,other);
  expect(await current()).toEqual([{active_map_id:other}]);
  expect((await read('select map_id from gatherings')).map(x=>x.map_id)).toEqual([d,o,other]);
  await fight(newFight,other);
 }finally{await db.close();}
},15000);
