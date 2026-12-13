import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {icarusDB,id} from './fixtures/icarus-db.mjs';

const sql=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
const ledger=sql('20261204050000_chronicle_detailed_event_ledger.sql');
const explore=sql('20261209051612_adventure_player_turns.sql').split('-- Preserve the existing epoch, route, occupancy and movement-budget checks.')[1];
const migration=sql('20261213224057_chronicle_walked_steps.sql');
const [fight,actor,hero,viewer,session2,other,hidden,replaced]=[1,2,3,4,5,6,7,8].map(id);

it('captures committed legs across both move RPCs; rolls back, corrects and scopes them',async()=>{
 const db=await icarusDB();
 const query=async(q,args)=>(await db.query(q,args)).rows;
 const run=q=>db.exec(q);
 const move=(path)=>query('select public.move_adventure_combatant($1,3,5,8,$2) m',[actor,JSON.stringify(path)]);
 const travel=(path,request=id(18))=>query("select public.command_adventure_hex($1,$1,0,'move',$2) m",
   [fight,JSON.stringify({id:actor,from:[3,5],path,request_id:request})]);
 const events=()=>query("select combat_id,payload->'steps' as steps from public.chronicle_effective_events where event_type='play.walked' order by id");
 const totals=()=>query("select e.sequence,k,private.report_walked(e,k,$1) as steps from private.group_endings e cross join generate_series(0,2) k where e.combat_id=$2 order by k",[hero,fight]);
 try {
  await run(`
   create role service_role;
   create table public.campaigns(id uuid primary key);
   insert into public.campaigns values ('${fight}'),('${other}');
   create table public.characters(id uuid primary key,campaign_id uuid,name text,is_npc bool);
   insert into public.characters values ('${hero}','${fight}','Lyra',false);
   alter table public.combatants add column source_type text default 'character', add column source_id uuid default '${hero}';
   alter table public.adventure_map_figures add column character_id uuid default '${hero}',add column player_visible bool default true;
   create table public.game_sessions(id uuid,campaign_id uuid,status text);
   insert into public.game_sessions values ('${fight}','${fight}','active');
   create table public.adventure_hex_state(campaign_id uuid,map_id uuid,session_id uuid,
     epoch int default 0,round_no int default 0,paused_round int default 0,spent jsonb default '{}',trails jsonb default '{}',
     prefs jsonb default '{}',dispositions jsonb default '{}',unique(map_id,session_id));
   create table public.combat_log(combat_id uuid,campaign_id uuid,actor_id uuid,round_number int,event_type text);
   create table private.group_endings(sequence integer,campaign_id uuid,session_id uuid,combat_id uuid,report jsonb,audience uuid[]);
   create function private.can_read_ending(e private.group_endings) returns bool language sql as
     \$\$select '${viewer}'::uuid=any(e.audience)\$\$;
   create function private.report_character_cards(anchor private.group_endings, scope_index integer)
   returns jsonb language sql as \$\$
    select jsonb_build_object(
     'evidence',count(*),
     'test',true)
    from public.characters h group by h.id
   \$\$;
   ${ledger.slice(0,ledger.indexOf('create function private.chronicle_capture_combat_action'))}
   ${explore}
   ${migration}
   create or replace function private.icarus_step(c public.combatants,round_no int,x int,y int,transit boolean)
     returns int language sql as \$\$ select 2 \$\$;
   create function private.adventure_move_max(public.adventure_map_figures) returns int language sql as $$select 8$$;
   create function private.adventure_check_path(public.campaign_maps,public.adventure_map_figures,jsonb)
     returns void language sql as \$\$select\$\$;
   insert into private.group_endings values (1,'${fight}','${fight}','${fight}','{}',array['${viewer}'::uuid]);
  `);
  expect((await totals()).map(x=>x.steps)).toEqual([null,null,null]);
  expect((await travel([[4,5],[4,6]]))[0].m).toEqual([{id:actor}]);
  await run('update public.adventure_map_figures set q=3,r=5');
  await expect(travel([[4,5],[4,6]])).rejects.toThrow(/chronicle_walk_request_idx/);
  expect(await query('select q,r from public.adventure_map_figures')).toEqual([{q:3,r:5}]);
  await expect(travel([[5,5]],id(19))).rejects.toThrow(/angränsande/);

  await expect(move([{q:4,r:5,expected_cost:1},{q:5,r:5}])).rejects.toThrow(/Kostnaden/);
  expect(await events()).toEqual([{combat_id:null,steps:2}]);
  const path=[{q:4,r:5},{q:5,r:5}];
  expect((await move(path))[0].m).toMatchObject({spent:4,interrupted:false});
  await expect(move(path)).rejects.toThrow(/flyttats|Outdated/);
  expect(await events()).toEqual([{combat_id:null,steps:2},{combat_id:fight,steps:2}]);
  expect((await totals()).map(x=>Number(x.steps))).toEqual([2,4,4]);
  const card=(await query('select private.report_character_cards(e,0) c from private.group_endings e'))[0].c;
  expect(card.steps).toBe(2);

  await run(`insert into public.combat_log values ('${fight}','${fight}','${actor}',2,'turn_undo'),('${fight}','${fight}','${actor}',2,'turn_undo');`);
  expect((await totals()).map(x=>x.steps===null?null:Number(x.steps))).toEqual([null,2,2]);
  expect(await query("select id from public.chronicle_events where event_type='play.walk_correction'")).toHaveLength(1);

  await run(`
   update public.combatants set q=3,r=5,movement_remaining=8;
   create function private.test_stop() returns trigger language plpgsql as \$\$begin
     if new.q=4 then new.status='defeated';new.current_kp=0;end if; return new; end\$\$;
   create trigger test_stop before update of q on public.combatants for each row execute function private.test_stop();
  `);
  expect((await move(path))[0].m).toMatchObject({spent:2,interrupted:true,q:4});
  expect((await totals()).map(x=>Number(x.steps))).toEqual([1,3,3]);

  await run(`
   drop trigger test_stop on public.combatants;
   update public.combatants set q=3,r=5,movement_remaining=8,status='active',current_kp=8,flying=true;
  `);
  await move(path);
  expect((await totals()).map(x=>Number(x.steps))).toEqual([1,3,3]);

  await run(`
   update public.characters set is_npc=true;
   update public.adventure_map_figures set q=3,r=5;
  `);
  await travel([[4,5]],id(20));
  expect((await totals()).map(x=>Number(x.steps))).toEqual([1,3,3]);
  await run(`
   update public.characters set is_npc=false;
   insert into private.group_endings values
    (2,'${fight}','${session2}','${hidden}','{"characterCards":[{"id":"${hero}"}]}',array['${other}'::uuid]),
    (3,'${fight}','${session2}','${replaced}','{}',array['${viewer}'::uuid]),
    (4,'${fight}','${session2}',null,'{}',array['${viewer}'::uuid]);
   select private.chronicle_walk('${fight}','${session2}','${hidden}',null,2,'${actor}','${hero}',7);
   select private.chronicle_walk('${fight}','${session2}','${replaced}',null,2,'${actor}','${hero}',9);
   select private.chronicle_walk('${fight}','${session2}',null,null,null,null,'${hero}',5);
   select private.chronicle_walk('${other}','${session2}',null,null,null,null,'${hero}',20);
  `);
  expect((await totals()).map(x=>Number(x.steps))).toEqual([1,3,8]);
  await run('set role authenticated');
  await expect(query('select private.chronicle_walk($1,$1,null,null,null,null,$2,12)',[fight,hero])).rejects.toThrow(/permission denied/);
 } finally {await db.close();}
},30000);
