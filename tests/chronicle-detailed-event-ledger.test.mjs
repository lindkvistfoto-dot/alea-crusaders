import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, test } from 'vitest';

const migration = readFileSync(new URL('../supabase/migrations/20261204050000_chronicle_detailed_event_ledger.sql', import.meta.url), 'utf8');
const statistics = readFileSync(new URL('../supabase/migrations/20261204052000_chronicle_character_statistics.sql', import.meta.url), 'utf8');
const playStatistics = readFileSync(new URL('../supabase/migrations/20261204120000_chronicle_play_statistics.sql', import.meta.url), 'utf8');
const uuid = (n) => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const campaign = uuid(1), otherCampaign = uuid(2), session = uuid(3), combat = uuid(4), map = uuid(5);
const hero = uuid(6), skeleton = uuid(7), orc = uuid(8), monster1 = uuid(9), monster2 = uuid(10);
const action = uuid(11), player = uuid(12), foreignCombatant = uuid(13);
let db;
const attack = (body) => ({
  success: true, outcome: 'perfect', roll: 1, confirmation_roll: 2, fv: 15,
  hit_resolved: true, weapon_key: 'broadsword', weapon_name: 'Bredsvärd',
  hit_location: { key: 'head', roll: 1 }, parry: { roll: 19, success: false },
  damage: { damage_rolls: [{ value: 6 }], weapon_formula: '1T8', damage_bonus_value: 2,
    armor_absorption: 1, net_damage: 7, kp_before: 7, kp_after: 0, defeated: true },
  ...body,
});
async function put(id, { result, status = 'resolved', action_type = 'attack', target = skeleton } = {}) {
  await db.query(`insert into public.combat_actions
    (id,campaign_id,combat_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result)
    values ($1,$2,$3,$4,$5,2,'attack',$6,$7,$8)
    on conflict(id) do update set target_combatant_id=excluded.target_combatant_id,
    action_type=excluded.action_type,status=excluded.status,result=excluded.result,updated_at=clock_timestamp()`,
    [id,campaign,combat,hero,target,action_type,status,JSON.stringify(result??{})]);
}
const rows = async (q, args) => (await db.query(q,args)).rows;
const facts = (type) => rows('select * from public.chronicle_effective_events where event_type=$1 order by id',[type]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema private;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('app.player_id',true),'')::uuid $$;
    create table public.characters(id uuid primary key,campaign_id uuid,owner_id uuid,name text);
    create table public.game_session_participants(session_id uuid,campaign_id uuid,character_id uuid);
    create table public.campaign_journal_entries (
      id uuid primary key, campaign_id uuid, event_type text, title text, outcome text,
      details jsonb, created_by uuid default auth.uid()
    );

    grant usage on schema private to authenticated;
    create function private.is_admin() returns boolean language sql stable as $$
      select nullif(current_setting('app.role',true),'') = 'admin' $$;
    create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$
      select nullif(current_setting('app.role',true),'')='gm' and
        nullif(current_setting('app.campaign',true),'') = $1::text $$;
    create table public.campaigns (id uuid primary key);
    create table public.game_sessions (id uuid primary key,campaign_id uuid not null,status text,session_date date);
    grant select on public.game_sessions, public.game_session_participants to authenticated;
    create table public.combat_instances (id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,round_number integer);
    create table public.combatants (
      id uuid primary key, combat_id uuid, campaign_id uuid, source_type text, source_id uuid,
      name_snapshot text, state jsonb default '{}', q integer, r integer
    );
    create table public.campaign_monsters (
      id uuid primary key, campaign_id uuid, monster_key text, monster_type text, race text
    );
    create table public.combat_actions (
      id uuid primary key, campaign_id uuid not null, combat_id uuid references public.combat_instances on delete cascade,
      combatant_id uuid not null, target_combatant_id uuid, round_number integer, phase text, action_type text,
      status text, result jsonb, source_data jsonb default '{}', updated_at timestamptz default clock_timestamp()
    );
    insert into public.campaigns values ('${campaign}'),('${otherCampaign}');
    insert into public.combat_instances values ('${combat}','${campaign}','${session}','${map}',5);
    insert into public.campaign_monsters values
      ('${monster1}','${campaign}','skeleton-warrior','undead','Skelett'),
      ('${monster2}','${campaign}','orc','humanoid','Orch');
    insert into public.combatants values
      ('${hero}','${combat}','${campaign}','character','${player}','Astrid','{}',0,1),
      ('${skeleton}','${combat}','${campaign}','monster','${monster1}','Väktare 1','{}',1,1),
      ('${orc}','${combat}','${campaign}','monster','${monster2}','Väktare 2','{}',2,1),
      ('${foreignCombatant}','${combat}','${otherCampaign}','monster','${monster1}','Dolt mål','{}',2,3);
  `);
  await db.exec(migration);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261207111000_chronicle_spell_cast_round.sql',import.meta.url),'utf8'));
  await db.exec(statistics);
  await db.exec(playStatistics);
}, 30_000);
afterAll(async () => db?.close());

test('captures exact finalized attack and typed defeat; repeat update is not a new fact', async () => {
  await put(action, {result:attack({hit_resolved:false})});
  expect(await facts('combat.attack_resolved')).toHaveLength(0);
  await put(action, {result:attack()});
  await put(action, {result:attack()});
  const attacks = await facts('combat.attack_resolved');
  expect(attacks).toHaveLength(1);
  expect(attacks[0]).toMatchObject({
    actor_source_id:player, target_race:'Skelett',target_monster_key:'skeleton-warrior',
    session_id:session, map_id:map, round_number:2,
    payload:{result:attack(),actor_hex:[0,1],target_hex:[1,1]},
  });
  const defeated = await facts('combat.defeat');
  expect(defeated).toHaveLength(1);
  expect(defeated[0]).toMatchObject({source_event_id:attacks[0].id,target_monster_type:'undead'});
});

test('undo retracts attack and dependent defeat without erasing either; replay counts once', async () => {
  await put(action, {status:'planned'});
  expect(await facts('combat.attack_resolved')).toHaveLength(0);
  expect(await facts('combat.defeat')).toHaveLength(0);
  expect(await rows('select * from public.chronicle_events')).toHaveLength(3);
  await put(action, {result:attack()});
  expect(await facts('combat.defeat')).toHaveLength(1);
  await db.query('delete from public.combat_actions where id=$1',[action]);
  expect(await facts('combat.defeat')).toHaveLength(0);
});

test('records misses and parry results with no invented damage or defeat', async () => {
  await put(uuid(14), {result:{outcome:'failure',success:false,roll:19,hit_resolved:true}});
  await put(uuid(15), {action_type:'parry',result:{outcome:'success',success:true,roll:2}});
  expect(await facts('combat.attack_resolved')).toMatchObject([{payload:{result:{roll:19}}}]);
  expect(await facts('combat.parry_resolved')).toMatchObject([{payload:{result:{roll:2}}}]);
  expect(await facts('combat.defeat')).toHaveLength(0);
});

test('records spell outcome, secondary targets and only real transitions to zero KP', async () => {
  const damage = attack().damage;
  const spellResult = {outcome:'success',success:true,roll:7,spell_name:'Eld',target_results:[
    {target_id:skeleton,damage},
    {target_id:skeleton,damage:{...damage,kp_before:0}},
    {target_id:orc,damage:{...damage,defeated:false,kp_after:2}},
    {target_id:foreignCombatant,damage},
    {target_id:'bad-id',damage},
  ]};
  await put(uuid(16),{action_type:'spell',result:{...spellResult,awaiting_antimagic:true}});
  expect(await facts('combat.spell_resolved')).toHaveLength(0);
  await put(uuid(16),{action_type:'spell',result:spellResult});
  expect(await facts('combat.spell_resolved')).toHaveLength(1);
  expect((await facts('combat.spell_target')).map(r=>r.target_race)).toEqual(['Skelett','Skelett','Orch']);
  expect(await facts('combat.defeat')).toMatchObject([{target_monster_key:'skeleton-warrior'}]);
});

test('logs session status changes but not no-op updates', async () => {
  await db.query("insert into public.game_sessions values ($1,$2,'active',current_date)",[session,campaign]);
  await db.query("update public.game_sessions set status='active' where id=$1",[session]);
  await db.query("update public.game_sessions set status='paused' where id=$1",[session]);
  expect(await facts('session.status_changed')).toMatchObject([
    {payload:{status:'active',previous_status:null}},{payload:{status:'paused',previous_status:'active'}},
  ]);
});

test('rebuilds career, campaign, session and combat stats without double-counting spell damage or foes', async () => {
  const stat = (scope, scopeId, id=player) => rows(
    'select * from public.chronicle_character_statistics($1,$2,$3)',[id,scope,scopeId]);
  for (const [scope, id] of [['career',null],['campaign',campaign],['session',session],['combat',combat]]) {
    expect(await stat(scope,id)).toEqual(expect.arrayContaining([
      {metric:'defeats',dimension:'target_race',dimension_value:'Skelett',total:1},
      {metric:'attacks',dimension:null,dimension_value:null,total:1},
      {metric:'net_damage',dimension:null,dimension_value:null,total:21},
      {metric:'spells',dimension:null,dimension_value:null,total:1},
    ]));
  }
  expect(await stat('campaign',otherCampaign)).toEqual([]);
  expect(await stat('career',null,uuid(100))).toEqual([]);
  expect(await stat('nonsense',combat)).toEqual([]);
  await put(uuid(19),{result:attack()});
  try {
    expect((await stat('career',null)).filter(x=>x.metric==='defeats' && x.dimension===null)).toMatchObject([{total:1}]);
  } finally { await db.query('delete from public.combat_actions where id=$1',[uuid(19)]); }
});

test('raw and effective history are read-only and restricted to a GM of the campaign', async () => {
  await db.exec("set role authenticated; set app.role='gm'; set app.campaign='"+otherCampaign+"'");
  try {
    expect(await facts('combat.defeat')).toHaveLength(0);
    expect(await rows('select * from public.chronicle_character_statistics($1)',[player])).toEqual([]);
    await db.exec("set app.campaign='"+campaign+"'; set app.role='player'");
    expect(await rows('select * from public.chronicle_events')).toHaveLength(0);
    await db.exec("set app.role='gm'");
    expect(await facts('combat.defeat')).toHaveLength(1);
    await expect(db.exec('delete from public.chronicle_events')).rejects.toThrow(/permission denied/);
    await db.exec('reset role; set role anon');
    await expect(facts('combat.defeat')).rejects.toThrow(/permission denied/);
  } finally { await db.exec('reset role'); }
});

test('a delayed cast retains its preparation row while Chronicle records the actual cast round once',async()=>{
 const id=uuid(47),result={outcome:'fail',success:false,cast_round:5,roll:10,fv:8,effect_grade:2,psy_cost:1};
 await put(id,{action_type:'spell',status:'planned'});
 await put(id,{action_type:'spell',result});
 await put(id,{action_type:'spell',result});
 expect(await rows('select round_number from combat_actions where id=$1',[id])).toEqual([{round_number:2}]);
 expect((await facts('combat.spell_resolved')).filter(row=>row.source_action_id===id)).toMatchObject([
  {round_number:5,payload:{result}}
 ]);
 await put(id,{action_type:"spell",status:"planned"});
});

test('removing a combat does not silently erase the durable facts', async () => {
  await db.query('delete from public.combat_instances where id=$1',[combat]);
  expect(await facts('combat.defeat')).toHaveLength(1);
});


test('attributes final journal rolls by verified character and live game meeting; skips old, mismatched and unowned entries', async () => {
  const who = uuid(25), stranger=uuid(26);
  await db.exec(`set app.role='player'; set app.player_id='${who}'; update public.game_sessions set status='active' where id='${session}';
    insert into public.characters values ('${player}','${campaign}','${who}','Astrid'),
      ('${stranger}','${otherCampaign}','${who}','Other'),
      ('${uuid(27)}','${campaign}','${stranger}','Not owned');
    insert into public.game_session_participants values ('${session}','${campaign}','${player}');`);
  async function journal(id, kind, actor, extra, outcome='perfect') {
    await db.query('insert into public.campaign_journal_entries (id,campaign_id,event_type,title,outcome,details) values ($1,$2,$3,$4,$5,$6) on conflict do nothing',
      [uuid(id),campaign,kind,kind,outcome,JSON.stringify({first:1,confirmation:5,fv:12,...extra, ...(actor===undefined?{}:{chronicle:{version:1,character_id:actor,skill_key:'tracking',spell_key:'light'}})})]);
  }
  await journal(31,'skill',player,{});
  await journal(31,'skill',player,{});
  await journal(32,'skill',stranger,{});
  await journal(33,'skill',undefined,{});
  await journal(34,'skill',uuid(27),{});
  await journal(35,'spell',player,{roll:17},'fail');
  await journal(36,'dice',null,{rolls:[{sides:20,value:14}],total:14},'');
  await db.query("update public.game_sessions set status='paused' where id=$1",[session]);
  await journal(37,'skill',player,{});
  expect(await facts('play.skill_resolved')).toMatchObject([
    {actor_source_id:player,session_id:session,payload:{skill_key:'tracking',result:{first:1,confirmation:5,fv:12,outcome:'perfect'}}},
    {actor_source_id:player,session_id:null},
  ]);
  await db.exec(`set app.role='gm'; set app.campaign='${campaign}'`);
  const stats=(scope,id)=>rows('select * from public.chronicle_character_statistics($1,$2,$3)',[player,scope,id]);
  expect(await stats('session',session)).toEqual(expect.arrayContaining([
    {metric:'skill_checks',dimension:'skill_key',dimension_value:'tracking',total:1},
    {metric:'sessions_attended',dimension:null,dimension_value:null,total:1},
    {metric:'sessions_with_activity',dimension:null,dimension_value:null,total:1},
    {metric:'spells',dimension:'spell_key',dimension_value:'light',total:1},
  ]));
  expect(await stats('career',null)).toContainEqual({metric:'skill_checks',dimension:null,dimension_value:null,total:2});
  const summary=()=>rows('select * from public.chronicle_session_statistics($1)',[session]);
  await db.exec(`set role authenticated; set app.role='gm'; set app.campaign='${otherCampaign}'`);
  try {
    expect(await summary()).toEqual([]);
    expect(await stats('career',null)).toEqual([]);
    await db.exec(`set app.campaign='${campaign}'`);
    expect(await summary()).toMatchObject([{skill_checks:1,spells:2,free_dice_rolls:1,participants:1}]);
  } finally {await db.exec('reset role')}
});
