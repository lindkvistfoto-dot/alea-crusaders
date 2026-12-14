import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {it,expect} from 'vitest';

const sql=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
const candidate=sql('20261214192521_encounter_cue_and_terrain_plans');
function original(file,name){
  const source=sql(file);
  const start=source.indexOf('create function private.'+name+'(');
  if(start<0)throw Error('Missing fixture '+name);
  return source.slice(start,source.indexOf('$$;',start)+3);
}
it('keeps atomic revisions, permissions, per-fight object rotation and current terrain',async()=>{
  const db=new PGlite();
  const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
  const rows=async(q,args=[])=>(await db.query(q,args)).rows;
  try{
    await db.exec(`
      create schema private;
      create role authenticated;
      create table public.adventure_live_signals(encounter_id uuid primary key, revision bigint, state_revision bigint);
      create table public.combat_battlefield_objects(combat_id uuid,q int,r int,properties jsonb,rotation smallint,footprint jsonb);
      create function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$select$$;
      create function private.adventure_push_cue() returns trigger language plpgsql as $$begin return null;end$$;
      ${original('20261208203000_encounter_live_motion','adventure_notify')}
      ${original('20261210191000_icarus_air_passage','icarus_objects')}
      revoke all on all functions in schema private from public,authenticated;
      insert into public.combat_battlefield_objects values
       ('${a}',4,5,'{}',1,'[{"q":0,"r":0},{"q":1,"r":0}]'),
       ('${b}',8,1,'{"movement_mode":"free"}',0,'[{"q":0,"r":0}]');
    `);
    const identity=()=>rows(`select oid,proowner,proacl::text,prosecdef,provolatile
      from pg_proc where pronamespace='private'::regnamespace order by oid`);
    const cells=id=>rows('select * from private.icarus_objects($1) order by q,r',[id]);
    const notify=async(id,state)=>Number((await rows('select private.adventure_notify($1,$2) n',[id,state]))[0].n);
    const before=await identity(),expected=await cells(a);
    expect(await notify(a,true)).toBe(1);
    await db.exec(candidate);
    expect(await identity()).toEqual(before);
    for(let i=0;i<8;i++){
      expect(await cells(a)).toEqual(expected);
      expect(await cells(b)).toEqual([{q:8,r:1,mode:'free'}]);
      expect(await notify(a,false)).toBe(i+2);
    }
    await db.exec("update combat_battlefield_objects set rotation=0,properties='{\"movement_mode\":\"difficult\"}' where q=4");
    expect(await cells(a)).toEqual([{q:4,r:5,mode:'difficult'},{q:5,r:5,mode:'difficult'}]);
    expect(await notify(b,false)).toBe(1);
    await db.exec('begin');
    expect(await notify(a,true)).toBe(10);
    await db.exec('rollback');
    expect(await notify(a,true)).toBe(10);
    expect(await rows('select revision::int,state_revision::int from adventure_live_signals order by encounter_id'))
      .toEqual([{revision:10,state_revision:2},{revision:1,state_revision:0}]);
  }finally{await db.close();}
},30000);

it('rechecks dice and damage visibility and recipients on every execution of a shared plan',async()=>{
  const db=new PGlite(),f='00000000-0000-4000-8000-000000000001';
  const trigger=sql('20261209090000_encounter_stability').split('revoke all on function private.adventure_push_cue')[0];
  const count=async()=>Number((await db.query('select count(*) n from realtime.outbox')).rows[0].n);
  try{
    await db.exec(`
      create schema private;
      create schema realtime;
      create table realtime.outbox(payload jsonb,topic text);
      create function realtime.send(jsonb,text,text,boolean) returns void language sql
        as $$insert into realtime.outbox values ($1,$3)$$;
      create table combat_instances(id uuid,campaign_id uuid,map_id uuid,session_id uuid,status text,settings jsonb);
      create table campaign_maps(id uuid,campaign_id uuid,player_visible boolean,fully_revealed boolean);
      create table game_sessions(id uuid,campaign_id uuid,status text);
      create table campaign_members(campaign_id uuid,user_id uuid);
      create table combat_log(id serial,combat_id uuid,actor_id uuid,target_id uuid,phase text,player_visible boolean,details jsonb);
      create table private.adventure_live_events(encounter_id uuid,revision bigint,actor_id uuid,target_id uuid,
        kind text,payload jsonb,moved_at timestamptz default clock_timestamp());
      create table adventure_live_signals(encounter_id uuid primary key, revision bigint, state_revision bigint);
      create table actors(id uuid,visible boolean);
      create table combat_battlefield_objects(combat_id uuid,q int,r int,properties jsonb,rotation smallint,footprint jsonb);
      create function private.adventure_live_actor(uuid,uuid) returns boolean language sql stable as $$
        select exists(select from public.actors where id=$2 and visible)$$;
      create function private.adventure_motion_visible(uuid,uuid,jsonb) returns boolean language sql as $$select true$$;
      ${original('20261208203000_encounter_live_motion','adventure_notify')}
      ${original('20261208203000_encounter_live_motion','adventure_emit')}
      ${original('20261210191000_icarus_air_passage','icarus_objects')}
      ${trigger}
      create trigger dice after insert on private.adventure_live_events for each row execute function private.adventure_push_cue();
      create trigger damage after insert on combat_log for each row execute function private.adventure_push_cue();
      insert into combat_instances values ('${f}','${f}','${f}','${f}','active','{"origin":"adventure"}');
      insert into campaign_maps values ('${f}','${f}',true,true);
      insert into game_sessions values ('${f}','${f}','active');
      insert into campaign_members values ('${f}','${f}');
      insert into actors values ('${f}',true);
      ${candidate}
    `);
    const emit=()=>db.exec(`
      select private.adventure_emit('${f}','${f}','${f}','dice','{"kind":"attack"}');
      insert into combat_log(combat_id,actor_id,target_id,phase,player_visible,details)
        values ('${f}','${f}','${f}','damage',true,'{"kp_before":8,"kp_after":6,"note":"private"}');
    `);
    for(let i=0;i<6;i++)await emit();
    expect(await count()).toBe(12);
    await db.exec('update actors set visible=false');
    await emit();
    expect(await count()).toBe(12);
    await db.exec('update actors set visible=true;update campaign_members set user_id=gen_random_uuid()');
    await emit();
    expect(await count()).toBe(14);
    const [stats]=(await db.query(`select count(distinct topic)::int recipients,
      count(*) filter(where payload->>'kind'='loss' and payload->>'data'='2')::int losses,
      bool_or(payload::text like '%private%') leaked from realtime.outbox`)).rows;
    expect(stats).toEqual({recipients:2,losses:7,leaked:false});
    await db.exec("update game_sessions set status='closed'");
    await emit();
    expect(await count()).toBe(14);
  }finally{await db.close();}
},30000);
