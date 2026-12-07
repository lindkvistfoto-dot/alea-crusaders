import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';

const sql = name => readFileSync(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8');
const uuid = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const honor = 'a3d613fb-6061-4bf9-ac99-00268e757df8';
const [campaign, other, session, later, foreignSession, writer, player, foe, actor, victim, battle, secondBattle, secondActor, secondVictim, npc, npcActor, alternative] = Array.from({length:17}, (_,i) => uuid(i + 1));
const source = id => 'chronicle.award:mitt-i-plymen:session:' + id;
let db;

const attack = (delta={}) => ({
  success:true, outcome:'success', attack_mode:'melee', hit_resolved:true,
  awaiting_parry:false, parry_decision:'declined', hit_location:{key:'head'},
  damage:{net_damage:2,kp_before:9,kp_after:7},
  ...delta
});
const rows = async (q,args) => (await db.query(q,args)).rows;
const grants = () => rows('select id,source_event_id,award_tier,revoked_at,revocation_reason from public.honor_grants order by source_event_id nulls first');
const tiers = async () => (await grants()).filter(row => !row.revoked_at).map(row => [row.source_event_id,row.award_tier]);
async function put(n,{result=attack(),status='resolved',kind='attack',combat=battle,who=actor,target=victim}={}) {
  await db.query(`insert into public.combat_actions
    (id,campaign_id,combat_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result)
    values ($1,$2,$3,$4,$5,1,'attack',$6,$7,$8)
    on conflict(id) do update set target_combatant_id=excluded.target_combatant_id,
    action_type=excluded.action_type,status=excluded.status,result=excluded.result`,
    [uuid(n),campaign,combat,who,target,kind,status,JSON.stringify(result)]);
}
const undo = n => db.query('delete from public.combat_actions where id=$1', [uuid(n)]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema private; create schema auth;
    grant usage on schema private to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('app.player_id',true),'')::uuid $$;
    create function private.is_admin() returns boolean language sql stable as $$
      select coalesce(current_setting('app.role',true)='admin',false) $$;
    create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$
      select coalesce(current_setting('app.role',true)='gm' and current_setting('app.campaign',true)=$1::text,false) $$;
    create table public.campaigns (id uuid primary key);
    create table public.characters(id uuid primary key,campaign_id uuid not null,is_npc boolean not null default false);
    create table public.game_sessions (id uuid primary key,campaign_id uuid not null,status text);
    create table public.combat_instances (id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid);
    create table public.combatants (id uuid primary key, combat_id uuid, campaign_id uuid, source_type text,
      source_id uuid,name_snapshot text,state jsonb default '{}',q integer,r integer);
    create table public.campaign_monsters (id uuid primary key,campaign_id uuid,monster_key text,monster_type text,race text);
    create table public.combat_actions (
      id uuid primary key, campaign_id uuid not null, combat_id uuid not null, combatant_id uuid not null,
      target_combatant_id uuid, round_number integer, phase text, action_type text,
      status text, result jsonb, source_data jsonb default '{}', updated_at timestamptz not null default clock_timestamp()
    );
    alter table public.combat_actions enable row level security;
    grant select,insert,update,delete on public.combat_actions to authenticated;
    create policy combat_actions_gm on public.combat_actions to authenticated
      using (private.is_admin() or private.is_campaign_gm(campaign_id))
      with check (private.is_admin() or private.is_campaign_gm(campaign_id));
    create table public.honor_definitions (id uuid primary key,campaign_id uuid,category text not null,
      status text not null,grant_mode text not null,image_asset_id text);
    create table public.arcane_system_assets (asset_key text primary key,asset_path text);
    create table public.honor_grants (
      id uuid primary key default gen_random_uuid(),honor_id uuid references public.honor_definitions(id),
      character_id uuid references public.characters(id),granted_by uuid not null,reason text,source_event_id text,
      award_tier text check (award_tier in ('bronze','silver','gold')),revoked_at timestamptz,revoked_by uuid,revocation_reason text,
      check ((revoked_at is null)=(revoked_by is null))
    );
    alter table public.honor_grants enable row level security;
    grant select,insert on public.honor_grants to authenticated;
    create policy honor_read_fixture on public.honor_grants for select to authenticated using (true);
    create policy honor_gm_attempt on public.honor_grants for insert to authenticated with check (true);
    create unique index honor_one_active_grant on public.honor_grants(honor_id,character_id) where revoked_at is null;
    create unique index honor_event_idempotency on public.honor_grants(honor_id,character_id,source_event_id) where source_event_id is not null;
    insert into public.campaigns values ('${campaign}'),('${other}');
    insert into public.characters values ('${player}','${campaign}',false),('${npc}','${campaign}',true),('${alternative}','${campaign}',false);
    insert into public.game_sessions values ('${session}','${campaign}','active'),('${later}','${campaign}','active'),('${foreignSession}','${other}','active');
    insert into public.combat_instances values ('${battle}','${campaign}','${session}',null),('${secondBattle}','${campaign}','${later}',null);
    insert into public.combatants (id,combat_id,campaign_id,source_type,source_id) values
      ('${actor}','${battle}','${campaign}','character','${player}'),
      ('${victim}','${battle}','${campaign}','monster','${foe}'),
      ('${npcActor}','${battle}','${campaign}','character','${npc}'),
      ('${secondActor}','${secondBattle}','${campaign}','character','${player}'),
      ('${secondVictim}','${secondBattle}','${campaign}','monster','${foe}');
    insert into public.arcane_system_assets values ('test-plymen','test.webp');
    set app.player_id='${writer}'; set app.campaign='${campaign}'; set app.role='gm';
  `);
  await db.exec(sql('20261204050000_chronicle_detailed_event_ledger'));
  await db.exec(sql('20261206083500_chronicle_mitt_i_plymen'));
},30_000);
beforeEach(async () => {
  await db.exec(`reset role; set app.player_id='${writer}'; set app.campaign='${campaign}'; set app.role='gm';
    truncate public.combat_actions,public.chronicle_events,public.honor_grants,public.honor_definitions;
    insert into public.honor_definitions values ('${honor}',null,'award','active','both','test-plymen');
    update public.combat_instances set session_id='${session}' where id='${battle}';
    update public.combat_instances set session_id='${later}' where id='${secondBattle}';
  `);
});
afterAll(async () => db?.close());

test('melee and ranged head hits, even with zero net damage, automatically award only highest tier', async () => {
  await db.exec('set role authenticated');
  await put(20); await put(21);
  expect(await tiers()).toEqual([]);
  await put(22,{result:attack({damage:{net_damage:0},attack_mode:'ranged',parry_decision:'not_applicable'})});
  expect(await tiers()).toEqual([[source(session),'bronze']]);
  const id = (await grants())[0].id;
  await put(23,{result:attack({parry_decision:'failed'})});
  expect(await tiers()).toEqual([[source(session),'silver']]);
  await put(24,{result:attack({parry_decision:'unavailable'})}); await put(25);
  expect(await tiers()).toEqual([[source(session),'gold']]);
  expect((await grants())[0].id).toBe(id);
});

test('excludes pending, miss, parried, non-head, unknown damage, self, NPC and spell results', async () => {
  const cases = [
    {result:attack({hit_resolved:false})}, {result:attack({outcome:'failure',success:false})},
    {result:attack({parry_decision:'parried'})}, {result:attack({awaiting_parry:true})},
    {result:attack({hit_location:{key:'left_arm'}})}, {result:attack({damage:null})},
    {result:attack({damage:{net_damage:'2'}})}, {result:attack({damage:{net_damage:-1}})},
    {target:actor}, {target:null}, {who:npcActor}, {kind:'spell'}, {status:'pending'}
  ];
  for (const [i,els] of cases.entries()) { await put(100+i,els); }
  await put(120); await put(121);
  expect(await tiers()).toEqual([]);
});

test('corrections downgrade and revoke only scoped automatic grant; replay restores same record', async () => {
  await db.query('insert into public.honor_grants (honor_id,character_id,granted_by,award_tier) values ($1,$2,$3,$4)',[honor,player,writer,'silver']);
  for (let i=20;i<25;i++) await put(i);
  const [manual, automatic] = await grants();
  await put(24,{result:attack({hit_location:{key:'torso'}})});
  expect(await tiers()).toEqual([[null,'silver'],[source(session),'silver']]);
  await undo(23); expect(await tiers()).toEqual([[null,'silver'],[source(session),'bronze']]);
  await undo(22); expect(await tiers()).toEqual([[null,'silver']]);
  expect((await grants())[1].revoked_at).not.toBeNull();
  await put(22); expect(await tiers()).toEqual([[null,'silver'],[source(session),'bronze']]);
  expect(await grants()).toMatchObject([manual,{id:automatic.id,revoked_at:null}]);
});

test('rerenders and duplicate ledger evidence for a canonical action and target do not count twice', async () => {
  await put(20); await put(21); await put(20); await put(20,{result:attack({parry_decision:'failed'})});
  await db.query(`insert into public.chronicle_events (campaign_id,session_id,combat_id,source_action_id,event_type,occurred_at,
    actor_combatant_id,actor_source_type,actor_source_id,target_combatant_id,payload)
    select campaign_id,session_id,combat_id,source_action_id,event_type,occurred_at,
    actor_combatant_id,actor_source_type,actor_source_id,target_combatant_id,payload from public.chronicle_effective_events where source_action_id=$1`,[uuid(20)]);
  expect(await tiers()).toEqual([]);
  await put(22);
  expect(await tiers()).toEqual([[source(session),'bronze']]);
});

test('independent meetings count separately and do not accept a session from another campaign', async () => {
  const elsewhere = {combat:secondBattle,who:secondActor,target:secondVictim};
  await put(20); await put(21); await put(30,elsewhere); await put(31,elsewhere);
  expect(await tiers()).toEqual([]);
  await put(22); await put(32,elsewhere);
  expect(await tiers()).toEqual([[source(session),'bronze'],[source(later),'bronze']]);
  await db.query('update public.combat_instances set session_id=$1 where id=$2',[foreignSession,secondBattle]);
  await put(33,elsewhere); await put(34,elsewhere); await put(35,elsewhere);
  expect(await tiers()).toEqual([[source(session),'bronze'],[source(later),'bronze']]);
});

test('absent definition and draft, manual mode or missing image are inert; no migration or activation backfill', async () => {
  await db.query('delete from public.honor_definitions where id=$1',[honor]);
  await put(20); await put(21); await put(22);
  await db.query("insert into public.honor_definitions values ($1,null,'award','draft','both','test-plymen')",[honor]);
  await put(23); expect(await tiers()).toEqual([]);
  await db.query("update public.honor_definitions set status='active',grant_mode='manual' where id=$1",[honor]);
  await put(24); expect(await tiers()).toEqual([]);
  await db.query("update public.honor_definitions set grant_mode='automatic',image_asset_id=null where id=$1",[honor]);
  await put(25); expect(await tiers()).toEqual([]);
  await db.query("update public.honor_definitions set image_asset_id='test-plymen' where id=$1",[honor]);
  expect(await tiers()).toEqual([]);
});

test('ordinary clients cannot call grant helper, insert reserved grant, or produce combat facts', async () => {
  await db.exec("set role authenticated; set app.role='player'");
  await expect(db.query('select private.chronicle_reconcile_mitt_i_plymen($1,$2,$3)',[campaign,session,player])).rejects.toThrow(/permission denied/);
  await expect(put(20)).rejects.toThrow(/row-level security/);
  await expect(db.query('insert into public.honor_grants(honor_id,character_id,granted_by,source_event_id) values ($1,$2,$3,$4)',[honor,player,writer,source(session)])).rejects.toThrow(/row-level security/);
  await db.exec('reset role');
  expect(await tiers()).toEqual([]);
});

test('head hits in different combats count together when the game meeting is the same', async () => {
  await db.query('update public.combat_instances set session_id=$1 where id=$2',[session,secondBattle]);
  await put(20); await put(21);
  await put(22,{combat:secondBattle,who:secondActor,target:secondVictim});
  expect(await tiers()).toEqual([[source(session),'bronze']]);
});

test('manual revocation of an automatic grant is not overwritten, and manual grants remain unique', async () => {
  for (let i=20;i<23;i++) await put(i);
  await db.query("update public.honor_grants set revoked_at=now(),revoked_by=$1,revocation_reason='Spelledarbeslut' where source_event_id=$2",[writer,source(session)]);
  await put(23); await put(24);
  expect(await tiers()).toEqual([]);
  expect(await grants()).toMatchObject([{revocation_reason:'Spelledarbeslut',award_tier:'bronze'}]);
  await db.exec('set role authenticated');
  const manual = () => db.query('insert into public.honor_grants(honor_id,character_id,granted_by) values ($1,$2,$3)',[honor,player,writer]);
  await manual();
  await expect(manual()).rejects.toThrow(/duplicate key/);
  await expect(db.query('insert into public.honor_grants(honor_id,character_id,granted_by,source_event_id) values ($1,$2,$3,$4)',[honor,player,writer,source(later)])).rejects.toThrow(/row-level security/);
});
