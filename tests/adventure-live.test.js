import {it,expect,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {liveReader,liveTravel} from '../features/map/adventure-live.js';
import {recordedOpening} from '../features/map/adventure-opening-replay.js';

it('joins at the current revision, drains concurrent signals once and ignores responses after leaving',async()=>{
  const deliver=vi.fn(),reload=vi.fn();
  let resolve;
  const read=vi.fn().mockResolvedValueOnce({revision:4,state:1,events:[]})
    .mockImplementationOnce(()=>new Promise(r=>resolve=r))
    .mockResolvedValueOnce({revision:7,state:2,events:[{revision:6},{revision:7}]})
    .mockImplementationOnce(()=>new Promise(r=>resolve=r));
  const reader=liveReader({read,deliver,reload,available:()=>true});
  await reader.start();
  const first=reader.refresh();void reader.refresh();
  resolve({revision:6,state:2,events:[{revision:5},{revision:6}]});await first;
  expect(deliver.mock.calls.map(([e])=>e.revision)).toEqual([5,6,7]);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(read.mock.calls.flat()).toEqual([null,4,6]);
  const late=reader.refresh();reader.stop();resolve({revision:8,state:3,events:[{revision:8}]});await late;
  expect(deliver).toHaveBeenCalledTimes(3);
});

it('skips only fully reconciled revision hints, including those received during a read',async()=>{
  let release;
  const read=vi.fn().mockResolvedValueOnce({revision:2,state:1,events:[]})
    .mockImplementationOnce(()=>new Promise(r=>release=r))
    .mockResolvedValue({revision:5,state:3,events:[]});
  const reader=liveReader({read,deliver:vi.fn(),reload:vi.fn(),available:()=>true});
  await reader.start();
  await reader.refresh({revision:2,state:1});
  expect(read).toHaveBeenCalledTimes(1);
  const pending=reader.refresh({revision:3,state:1});
  await reader.refresh({revision:4,state:2});
  release({revision:4,state:2,events:[]});await pending;
  expect(read).toHaveBeenCalledTimes(2);
  await reader.refresh({revision:4,state:3});
  await reader.refresh({revision:6,state:3});
  await reader.refresh({revision:4});
  await reader.refresh();
  expect(read.mock.calls.map(args=>args[0])).toEqual([null,2,4,5,5,5]);
  reader.stop();
});

it('keeps unconditional reconnect reads queued even when a row update is already covered',async()=>{
  let release;
  const read=vi.fn().mockImplementationOnce(()=>new Promise(r=>release=r))
    .mockResolvedValue({revision:7,state:2,events:[]});
  const reader=liveReader({read,deliver:vi.fn(),reload:vi.fn(),available:()=>true});
  const first=reader.start();
  await reader.refresh({revision:7,state:2});
  await reader.refresh();
  await reader.refresh({revision:6,state:1});
  release({revision:7,state:2,events:[]});await first;
  expect(read).toHaveBeenCalledTimes(2);
  reader.stop();
});

it('speeds up a missing dice notification without replaying a received face',async()=>{
  const deliver=vi.fn();
  const read=vi.fn().mockResolvedValueOnce({revision:2,state:1,events:[]})
    .mockResolvedValueOnce({revision:4,state:1,events:[{revision:3,kind:'dice'},{revision:4,kind:'dice'}]});
  const reader=liveReader({read,deliver,reload:vi.fn(),available:()=>true});
  await reader.start();
  reader.push({revision:3,kind:'dice',previous:2});
  expect(reader.missingCue({revision:3,state:1})).toBe(false);
  expect(reader.missingCue({revision:4,state:2})).toBe(false);
  expect(reader.missingCue({revision:4,state:1})).toBe(true);
  await reader.refresh({revision:4,state:1});
  reader.push({revision:4,kind:'dice',previous:3});
  expect(deliver.mock.calls.map(([e,source])=>[e.revision,source])).toEqual([[3,'push'],[4,'read']]);
  reader.stop();
});

it('follows bends, chains rapid moves and resumes at the same time after SVG replacement',()=>{
  let t=0;
  const token=()=>({animate:vi.fn(()=>({cancel:vi.fn(),finished:new Promise(()=>{})}))});
  const a=token(),b=token(),grid={xPitch:20,rowPitch:16};
  const travel=liveTravel({now:()=>t,motion:()=>80});
  travel.render([{id:'enemy',cell:[0,0],token:a}],grid);
  travel.move('enemy',[[4,4],[4,5]]);expect(a.animate).not.toHaveBeenCalled();
  travel.move('enemy',[[0,0],[1,0],[1,1]]);
  t=100;travel.move('enemy',[[1,1],[0,2]]);
  travel.render([{id:'enemy',cell:[0,2],token:b}],grid);
  expect(b.animate.mock.calls[0][0].map(f=>f.transform)).toEqual([
    'translate(-20px,-32px)','translate(0px,-32px)','translate(10px,-16px)','translate(0px,0px)']);
  expect(b.animate.mock.results[0].value.currentTime).toBe(100);
  travel.render([],grid);expect(b.animate.mock.results[0].value.cancel).toHaveBeenCalled();
});

it('replays only the current round’s public initiative',()=>{
  const logs=[1,2].map(n=>({event_type:'initiative',round_number:n,actor_id:'a',player_visible:true,
    created_at:new Date().toISOString(),details:{rank:1,die:n,smi:10,total:10+n}}));
  expect(recordedOpening({status:'active',round_number:2},[{id:'a',visible_to_players:true}],logs,false)[0].die).toBe(2);
});

it('filters paths and dice at write and read, rejects forged rolls and isolates encounters',async()=>{
 const db=new PGlite();
 const [fight,actor,target,map,session,campaign,gm,player,other]=Array.from({length:9},()=>crypto.randomUUID());
 const sql=readFileSync(new URL('../supabase/migrations/20261208203000_encounter_live_motion.sql',import.meta.url),'utf8');
 try{
  await db.exec(`
   create role authenticated;create role anon;create schema auth;create schema private;
   create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
   create function private.is_admin() returns boolean language sql as $$select false$$;
   create function private.is_campaign_member(uuid) returns boolean language sql as $$select auth.uid()='${player}'$$;
   create function private.is_campaign_gm(uuid) returns boolean language sql as $$select auth.uid()='${gm}'$$;
   create table combat_instances(id uuid primary key,campaign_id uuid,map_id uuid,session_id uuid,status text,settings jsonb,phase text,round_number int,active_actor_id uuid,active_responder_id uuid,updated_at timestamptz);
   create table campaign_maps(id uuid,campaign_id uuid,player_visible boolean,fully_revealed boolean);
   create table game_sessions(id uuid,campaign_id uuid,status text);
   create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,visible_to_players boolean,status text,state jsonb,source_instance_key text,q int,r int,current_kp int);
   create table combat_log(combat_id uuid,player_visible boolean);
   create table adventure_map_figures(id uuid,map_id uuid,campaign_id uuid,session_id uuid,player_visible boolean,q int,r int);
   create function private.adventure_figure_discovered(uuid,uuid,int,int) returns boolean language sql as $$select true$$;
   create function private.adventure_trail_visible(uuid,uuid,jsonb) returns boolean language sql as $$select $3->1 <> '[9,9]'::jsonb$$;
   create function public.read_adventure_eldsalamander_poses(uuid) returns table(combatant_id uuid) language sql as $$select null::uuid where false$$;
   create function private.adventure_check_path(campaign_maps,adventure_map_figures,jsonb) returns void language sql as $$select$$;
   create function public.alea_move_multhex(uuid,int,int,numeric,jsonb) returns jsonb language sql as $$select '{"q":2,"r":1,"interrupted":true}'::jsonb$$;
   insert into combat_instances values('${fight}','${campaign}','${map}','${session}','active','{"origin":"adventure"}');
   insert into campaign_maps values('${map}','${campaign}',true,false);
   insert into game_sessions values('${session}','${campaign}','active');
   ${[actor,target].map(id=>`insert into combatants values('${id}','${fight}','${campaign}',true,'active','{}','${id}',1,1,10);
   insert into adventure_map_figures values('${id}','${map}','${campaign}','${session}',true,1,1);`).join('')}
   ${sql}
   grant usage on schema private to authenticated;
   grant execute on function move_adventure_combatant(uuid,int,int,numeric,jsonb) to authenticated;
   set test.uid='${gm}';
  `);
  const roll=`select share_adventure_roll('${fight}','${actor}','${target}','attack','result','[[20,7]]',false,null)`;
  const feed=async(after=0)=>(await db.query(`select read_adventure_live('${fight}',${after}) b`)).rows[0].b;
  await db.exec(`select move_adventure_combatant('${actor}',1,1,12,'[{"q":2,"r":1},{"q":3,"r":1}]');${roll};
    update combatants set current_kp=7 where id='${target}';
    insert into combat_log values('${fight}',true);update combat_instances set phase='damage';
    set role authenticated;set test.uid='${player}'`);
  const batch=await feed();
  expect(batch.events.map(e=>e.data)).toEqual([[[1,1],[2,1]],expect.objectContaining({faces:[[20,7]]})]);
  expect(batch.state).toBe(4);
  expect((await feed('null')).events).toEqual([]);
  expect((await feed(batch.revision)).events).toEqual([]);
  expect((await db.query('select * from adventure_live_signals')).rows).toHaveLength(1);
  await expect(db.exec(roll)).rejects.toThrow(/Endast SL/);
  await expect(db.exec('select * from private.adventure_live_events')).rejects.toThrow(/permission denied/);
  await db.exec(`set test.uid='${other}'`);
  expect(await feed()).toBeNull();
  expect((await db.query('select * from adventure_live_signals')).rows).toEqual([]);
  await db.exec(`reset role;set test.uid='${gm}';update combatants set visible_to_players=false where id='${target}';${roll}`);
  expect((await feed()).events).toHaveLength(1);
  await db.exec('update combatants set visible_to_players=true');
  expect((await feed()).events).toHaveLength(2);
  await expect(db.exec(roll.replace('20,7','20,99'))).rejects.toThrow(/Ogiltigt/);
  expect((await db.query(`select private.adventure_motion_visible('${fight}','${actor}','[[1,1],[9,9],[2,1]]') ok`)).rows[0].ok).toBe(false);
  await db.exec("update combat_instances set settings=settings||'{\"position_scope\":\"battle\"}'");
  expect(await feed()).toBeNull();
  await db.exec('update campaign_maps set fully_revealed=true');
  expect((await feed()).events).toHaveLength(2);
  await db.exec(roll.replace('false,null','true,\'perfect\''));
  const joint=(await feed()).events;
  expect(joint).toHaveLength(3);
  expect(joint.at(-1).data).toMatchObject({stage:'result',faces:[[20,7]],confirmation:true,outcome:'perfect'});
  await db.exec("update game_sessions set status='closed'");
  expect(await feed()).toBeNull();
 }finally{await db.close();}
},30000);
