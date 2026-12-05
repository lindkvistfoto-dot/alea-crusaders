import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, test } from 'vitest';

const sql = readFileSync(new URL('../supabase/migrations/20261204123000_chronicle_bane_badges.sql',import.meta.url),'utf8');
const expansion = readFileSync(new URL('../supabase/migrations/20261204215500_chronicle_bane_all_races.sql',import.meta.url),'utf8');
const defaults = readFileSync(new URL('../supabase/migrations/20261204172000_chronicle_bane_badge_rule_links.sql',import.meta.url),'utf8');
const uuid = n => '00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const campaign=uuid(1), other=uuid(2), character=uuid(3), foe=uuid(4), combat=uuid(5);
const skeletonBadge='a57b39bb-7b0d-404d-8b45-814e03f1c76a', orcBadge='8362b23b-d6aa-447f-94bf-d64a86d1cafe', player=uuid(8), inactiveHero=uuid(9);
let db;
const rows=async(q,args)=>(await db.query(q,args)).rows;
const grants=()=>rows('select honor_id,award_tier,earned_gold_stars,revoked_at from public.honor_grants order by honor_id');
async function defeat(race,target,characterId=character,campaignId=campaign,side='enemies',payload={}){
 await db.query("insert into public.combatants values($1,$2,$3,'heroes'),($4,$2,$3,$5) on conflict (id) do update set side=excluded.side",[characterId,combat,campaignId,target,side]);
 const [{id:parent}]=await rows("insert into public.chronicle_events (campaign_id,event_type) values ($1,'combat.attack_resolved') returning id",[campaignId]);
 await db.query("insert into public.chronicle_events (campaign_id,combat_id,event_type,actor_source_type,actor_source_id,target_combatant_id,target_race,source_event_id,actor_combatant_id,payload) values ($1,$2,'combat.defeat','character',$3,$4,$5,$6,$3,$7)",[campaignId,combat,characterId,target,race,parent,payload]);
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
   create table public.rule_races(id text primary key,name text);
   insert into public.rule_races values ('skelett','Skelett'),('orch','Orch'),('manniska','Människa'),('graalv','Gråalv'),('skogsalv','Skogsalv'),('katten','Katten');
   create table public.combatants(id uuid primary key,combat_id uuid,campaign_id uuid,side text);
   create table public.honor_definitions(id uuid primary key,name text,type text,description text,requirement_text text,created_by uuid,tier_criteria jsonb,preview_variant_id uuid,campaign_id uuid,category text,status text,grant_mode text,visibility text default 'public',published_variant_id uuid,image_asset_id text);
   create table public.honor_relief_variants(id uuid primary key,honor_id uuid,status text,image_asset_id text,name text,material text,allow_overhang bool,created_by uuid);
   create table public.arcane_system_assets(asset_key text primary key,asset_path text);
   create table public.campaign_members(campaign_id uuid,user_id uuid);
   create table public.honor_grants(granted_at timestamptz default now(),id uuid primary key default gen_random_uuid(),honor_id uuid,character_id uuid,granted_by uuid,
     reason text,source_event_id text,earned_gold_stars smallint,award_tier text,revoked_at timestamptz,revoked_by uuid,revocation_reason text);
   create table public.chronicle_events (
     id bigint generated always as identity primary key,campaign_id uuid,combat_id uuid,event_type text,
     actor_source_type text,actor_source_id uuid,target_combatant_id uuid,target_race text,source_event_id bigint,corrects_event_id bigint unique,actor_combatant_id uuid,payload jsonb
   );
   create view public.chronicle_effective_events as select * from public.chronicle_events e
    where e.corrects_event_id is null and not exists(select 1 from public.chronicle_events x where x.corrects_event_id=coalesce(e.source_event_id,e.id));
   grant select on public.characters,public.chronicle_effective_events to authenticated;
   insert into public.campaigns values ('${campaign}'),('${other}');
   insert into public.characters values ('${character}','${campaign}',false),('${inactiveHero}','${other}',false);
   insert into public.honor_definitions (id,campaign_id,category,status,grant_mode,published_variant_id,image_asset_id) values
    ('${skeletonBadge}',null,'badge','active','automatic','${uuid(10)}',null),
    ('${orcBadge}',null,'badge','active','automatic','${uuid(11)}',null);
   insert into public.honor_relief_variants(id,honor_id,status,image_asset_id) values
    ('${uuid(10)}','${skeletonBadge}','published','badge-skeleton-art'),
    ('${uuid(11)}','${orcBadge}','published','badge-orc-art');
   insert into public.arcane_system_assets values ('badge-skeleton-art','skeleton.webp'),('badge-orc-art',null);
 `);
 await db.exec(sql);
 await db.query("update public.honor_definitions set name='Skelettbane',status='draft',created_by=$2 where id=$1",[skeletonBadge,player]);
 await db.query("update public.honor_definitions set name='Orcherbane',status='draft',created_by=$2 where id=$1",[orcBadge,player]);
 await db.exec(defaults);
 await db.exec(expansion);
},30000);
afterAll(async()=>db?.close());
const progress=()=>rows('select * from public.chronicle_bane_progress($1,$2)',[character,campaign]);
const humanProgress=async()=> (await progress()).find(x=>x.rule_key==='manniskabane');

test('seeds only matching registered races, preserving pilot identity and leaving every badge inactive',async()=>{
 expect((await rows('select race_key from public.chronicle_bane_rules order by 1')).map(x=>x.race_key)).toEqual(['graalv','manniska','orch','skelett','skogsalv']);
 expect(await rows("select name,status,bronze,silver,gold from public.honor_definitions join private.chronicle_bane_badge_defaults on honor_id=id join public.chronicle_bane_rules using(rule_key) order by race_key")).toEqual(
 ['Gråalvsbane','Människobane','Orcherbane','Skelettbane','Skogsalvsbane'].map(name=>({name,status:'draft',bronze:1,silver:10,gold:25})));
 expect(await rows("select count(*)::int count from public.honor_relief_variants v join public.honor_definitions d on d.preview_variant_id=v.id where v.status='draft' and v.image_asset_id is null")).toEqual([{count:3}]);
 expect(await rows('select * from public.chronicle_bane_bindings')).toEqual([]);
 expect(await grants()).toEqual([]);
});

test('counts typed enemy race only, excludes friendly fire, never rewrites raw race, and handles undo',async()=>{
 await db.exec("set app.role='gm'");
 const evidence=await defeat(' Människa ',foe);
 await defeat('manniska',foe); // retry, same target in the same combat
 await defeat('Människa',uuid(20),character,campaign,'heroes',{bane_race_key:'manniska'});
 await defeat('Människa',uuid(21),character,campaign,'neutral');
 await defeat('Människan',uuid(22));
 await defeat('Gråalv',uuid(23));
 expect(await humanProgress()).toMatchObject({defeated:1,earned_level:1});
 expect((await progress()).find(x=>x.rule_key==='graalvbane')).toMatchObject({defeated:1,earned_level:1});
 expect((await progress()).find(x=>x.rule_key==='skogsalvbane')).toMatchObject({defeated:0,earned_level:0});
 expect(await rows("select target_race,payload->>'bane_race_key' race from public.chronicle_events where source_event_id=$1",[evidence]))
  .toEqual([{target_race:' Människa ',race:'manniska'}]);
 await db.query("update public.combatants set side='heroes' where id=$1",[foe]);
 expect(await humanProgress()).toMatchObject({defeated:1});
 await undo(evidence);
 expect(await humanProgress()).toMatchObject({defeated:1});
 const [{id}]=await rows("select source_event_id id from public.chronicle_events where event_type='combat.defeat' and target_race='manniska'");
 await undo(id);
 expect(await humanProgress()).toMatchObject({defeated:0,earned_level:0});
});

test('new badge uses the same three tiers, maintains one grant, and demotes on correction', async()=>{
 const [{id}]=await rows("select id from public.honor_definitions where name='Människobane'");
 await db.query("update public.honor_definitions set status='active',grant_mode='automatic',image_asset_id='human-art' where id=$1",[id]);
 await db.exec("insert into public.arcane_system_assets values ('human-art','human.webp')");
 await db.query("insert into public.chronicle_bane_bindings values ($1,'manniskabane',$2,true)",[campaign,id]);
 for(let i=1;i<=25;i++){
  const evidence=await defeat('Människa',uuid(500+i));
  if([1,9,10,24,25].includes(i)) expect(await grants()).toMatchObject([{honor_id:id,earned_gold_stars:i>=25?3:i>=10?2:1,revoked_at:null}]);
  if(i===25) {
   await undo(evidence);
   expect(await grants()).toMatchObject([{honor_id:id,earned_gold_stars:2,revoked_at:null}]);
  }
 }
});
