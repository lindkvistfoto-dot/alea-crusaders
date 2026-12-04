import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, test } from 'vitest';

const sql = readFileSync(new URL('../supabase/migrations/20261204123000_chronicle_bane_badges.sql',import.meta.url),'utf8');
const uuid = n => '00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const campaign=uuid(1), other=uuid(2), character=uuid(3), foe=uuid(4), combat=uuid(5);
const skeletonBadge=uuid(6), orcBadge=uuid(7), player=uuid(8), inactiveHero=uuid(9);
let db;
const rows=async(q,args)=>(await db.query(q,args)).rows;
const grants=()=>rows('select honor_id,award_tier,earned_gold_stars,revoked_at from public.honor_grants order by honor_id');
async function defeat(race,target,characterId=character,campaignId=campaign){
 const [{id:parent}]=await rows("insert into public.chronicle_events (campaign_id,event_type) values ($1,'combat.attack_resolved') returning id",[campaignId]);
 await db.query("insert into public.chronicle_events (campaign_id,combat_id,event_type,actor_source_type,actor_source_id,target_combatant_id,target_race,source_event_id) values ($1,$2,'combat.defeat','character',$3,$4,$5,$6)",[campaignId,combat,characterId,target,race,parent]);
 return parent;
}
const undo=parent=>db.query("insert into public.chronicle_events (campaign_id,event_type,corrects_event_id) values ($1,'combat.event_correction',$2)",[campaign,parent]);
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`
   create role authenticated; create role anon; create schema private; create schema auth;
   grant usage on schema private to authenticated;
   create function auth.uid() returns uuid language sql stable as $$ select '${player}'::uuid $$;
   create function private.is_admin() returns boolean language sql stable as $$ select current_setting('app.role',true)='admin' $$;
   create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$
     select current_setting('app.role',true)='gm' and $1::text='${campaign}' $$;
   create table public.campaigns(id uuid primary key);
   create table public.characters(id uuid primary key,campaign_id uuid,is_npc boolean default false);
   create table public.honor_definitions(id uuid primary key,campaign_id uuid,category text,status text,grant_mode text,visibility text default 'public',published_variant_id uuid,image_asset_id text);
   create table public.honor_relief_variants(id uuid primary key,honor_id uuid,status text,image_asset_id text);
   create table public.arcane_system_assets(asset_key text primary key,asset_path text);
   create table public.campaign_members(campaign_id uuid,user_id uuid);
   create table public.honor_grants(granted_at timestamptz default now(),id uuid primary key default gen_random_uuid(),honor_id uuid,character_id uuid,granted_by uuid,
     reason text,source_event_id text,earned_gold_stars smallint,award_tier text,revoked_at timestamptz,revoked_by uuid,revocation_reason text);
   create table public.chronicle_events (
     id bigint generated always as identity primary key,campaign_id uuid,combat_id uuid,event_type text,
     actor_source_type text,actor_source_id uuid,target_combatant_id uuid,target_race text,source_event_id bigint,corrects_event_id bigint unique
   );
   create view public.chronicle_effective_events as select * from public.chronicle_events e
    where e.corrects_event_id is null and not exists(select 1 from public.chronicle_events x where x.corrects_event_id=coalesce(e.source_event_id,e.id));
   grant select on public.characters,public.chronicle_effective_events to authenticated;
   insert into public.campaigns values ('${campaign}'),('${other}');
   insert into public.characters values ('${character}','${campaign}',false),('${inactiveHero}','${other}',false);
   insert into public.honor_definitions (id,campaign_id,category,status,grant_mode,published_variant_id,image_asset_id) values
    ('${skeletonBadge}',null,'badge','active','automatic','${uuid(10)}',null),
    ('${orcBadge}',null,'badge','active','automatic','${uuid(11)}',null);
   insert into public.honor_relief_variants values
    ('${uuid(10)}','${skeletonBadge}','published','badge-skeleton-art'),
    ('${uuid(11)}','${orcBadge}','published','badge-orc-art');
   insert into public.arcane_system_assets values ('badge-skeleton-art','skeleton.webp'),('badge-orc-art',null);
 `);
 await db.exec(sql);
 await db.query("insert into public.chronicle_bane_bindings values ($1,'skelettbane',$2,true),($1,'orcherbane',$3,true)",[campaign,skeletonBadge,orcBadge]);
},30000);
afterAll(async()=>db?.close());

test('first genuine defeat earns bronze; retrying the same foe does not promote; counts exact race only',async()=>{
 const initial=await defeat(' Skelett ',foe);
 expect(await grants()).toMatchObject([{award_tier:'bronze',earned_gold_stars:1,revoked_at:null}]);
 const repeat=await defeat('Skelett',foe);
 await undo(initial);
 expect(await grants()).toMatchObject([{award_tier:'bronze'}]);
 await undo(repeat);
 expect((await grants())[0].revoked_at).not.toBeNull();
 await defeat('skelettliknande',uuid(60));
 expect((await grants())[0].revoked_at).not.toBeNull();
 await defeat('Skelett',foe);
 expect(await grants()).toMatchObject([{award_tier:'bronze',revoked_at:null}]);
});

test('upgrades at 10 and 25, downgrades on undo, and never creates duplicate grants',async()=>{
 for(let i=2;i<=25;i++){
  const p=await defeat('Skelett',uuid(100+i));
  if(i===9)expect(await grants()).toMatchObject([{award_tier:'bronze',earned_gold_stars:1}]);
  if(i===10||i===24)expect(await grants()).toMatchObject([{award_tier:'silver',earned_gold_stars:2}]);
  if(i===25){
   expect(await grants()).toMatchObject([{award_tier:'gold',earned_gold_stars:3}]);
   await undo(p);
   expect(await grants()).toMatchObject([{award_tier:'silver',earned_gold_stars:2}]);
  }
 }
});

test('unpublished art and other campaigns never auto-grant; enabling art uses the independent Orc count',async()=>{
 await defeat('Orch',uuid(180));
 await defeat('Skelett',uuid(181),inactiveHero,other);
 expect(await grants()).toHaveLength(1);
 await db.query("update public.arcane_system_assets set asset_path='orc.webp' where asset_key='badge-orc-art'");
 await defeat('Orch',uuid(182));
 expect(await grants()).toMatchObject([{honor_id:skeletonBadge,award_tier:'silver'},{honor_id:orcBadge,award_tier:'bronze'}]);
});

test('character and campaign scopes are checked, and player cannot bind rules or call the grant helper',async()=>{
 await db.exec("set role authenticated; set app.role='player'");
 try{
  const progress=(id,c)=>rows('select * from public.chronicle_bane_progress($1,$2)',[id,c]);
  expect(await progress(character,campaign)).toEqual([]);
  await expect(db.query('select private.chronicle_refresh_bane_grant($1,$2,$3)',[campaign,character,'orch'])).rejects.toThrow(/permission denied/);
  const updated=await rows('update public.chronicle_bane_bindings set enabled=false returning rule_key');
  expect(updated).toEqual([]);
  await db.exec("set app.role='gm'");
  expect(await progress(character,other)).toEqual([]);
  expect(await progress(inactiveHero,campaign)).toEqual([]);
  expect(await progress(character,campaign)).toMatchObject([
   {rule_key:'orcherbane',defeated:2,earned_level:1},{rule_key:'skelettbane',defeated:24,earned_level:2}
  ]);
 } finally{await db.exec('reset role')}
});
