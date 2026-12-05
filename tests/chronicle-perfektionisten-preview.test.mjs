import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {expect, test} from 'vitest';
import {projectPerfektionisten} from '../dev-tests/perfektionisten/model.mjs';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const clip = (source,start,end) => {
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 if(a<0||b<a)throw new Error('Production entrypoint not found: '+start);
 return source.slice(a,b);
};
const app=read('legacy/app.js');
const journal=read('features/journal/journal.js');
const ledger=read('supabase/migrations/20261204050000_chronicle_detailed_event_ledger.sql');
const play=read('supabase/migrations/20261204120000_chronicle_play_statistics.sql');
const preview=read('supabase/migrations/20261204233500_chronicle_perfektionisten_preview.sql');
const id = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const campaign=id(1), otherCampaign=id(2), character=id(3), otherCharacter=id(4), player=id(5), gm=id(6);
const first=id(11),second=id(12),third=id(13);
const honor='6a67121d-67ee-4943-82a3-83a15334d815';

test('production skill resolution, journal recorder, Chronicle, correction and one-trophy projection agree',async()=>{
 const db=new PGlite();
 try{
  await db.exec([
   'create schema private; create schema auth; create role authenticated; create role anon;',
   'grant usage on schema private,auth to authenticated;',
   "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.fixture_actor',true),'')::uuid $$;",
   'create function private.is_admin() returns boolean language sql stable as $$ select false $$;',
   "create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$ select auth.uid()='"+gm+"'::uuid and $1='"+campaign+"'::uuid $$;",
   'create table public.campaigns(id uuid primary key);',
   'create table public.characters(id uuid primary key,campaign_id uuid not null,owner_id uuid not null,name text not null,is_npc boolean not null default false);',
   'create table public.game_sessions(id uuid primary key,campaign_id uuid not null,status text not null);',
   'create table public.campaign_journal_entries(id uuid primary key default gen_random_uuid(), created_by uuid default auth.uid(), campaign_id uuid not null,event_type text not null, title text not null,message text not null,actor_name text,outcome text,player_visible boolean,details jsonb);',
   'create table public.honor_definitions(id uuid primary key,name text,category text,status text,campaign_id uuid,grant_mode text);',
   'create table public.honor_grants(honor_id uuid, character_id uuid);',
   'grant select on public.honor_definitions,public.game_sessions,public.characters to authenticated;',
   'grant insert on public.campaign_journal_entries to authenticated;',
  ].join('\n'));
  await db.exec(clip(ledger,'create table public.chronicle_events (','create function private.chronicle_capture_combat_action()'));
  await db.exec(clip(play,'alter table public.chronicle_events','create or replace function public.chronicle_character_statistics('));
  await db.exec(preview);
  await db.query('insert into public.campaigns values ($1),($2)',[campaign,otherCampaign]);
  await db.query("insert into public.characters values ($1,$2,$3,'Lyra',false),($4,$2,$3,'Astrid',false)",[character,campaign,player,otherCharacter]);
  await db.query("insert into public.game_sessions values ($1,$4,'active'),($2,$4,'paused'),($3,$4,'paused')",[first,second,third,campaign]);
  await db.query("insert into public.honor_definitions values ($1,'Perfektionisten','award','active',null,'manual'),($2,'Perfektionisten','award','active',null,'manual')",[honor,id(200)]);
  await db.query('insert into public.honor_grants values ($1,$2)',[honor,character]);
  const stat=async()=> (await db.query('select * from public.chronicle_preview_perfektionisten($1,$2)',[character,campaign])).rows;
  const as=async (role,uid) => {
   await db.exec('reset role; set role '+role+';');
   await db.query("select set_config('app.fixture_actor',$1,false)",[uid]);
  };
  const writes=[];
  const browser={
   window:{},diceJournalContext:{campaign_id:campaign,character_id:character,actor_name:'Lyra'},
   escAttr:String,$:()=>({innerHTML:''}),setTimeout:()=>{},
   awardErfFromSkillRoll:()=>{},jAuth:()=>true,jCampaign:()=>campaign,jRefresh:()=>{},
   dbJson:(path,opts)=>{
    expect(path).toBe('campaign_journal_entries');
    const x=JSON.parse(opts.body);
    return db.query('insert into public.campaign_journal_entries(campaign_id,event_type,title,message,actor_name,outcome,player_visible,details) values ($1,$2,$3,$4,$5,$6,$7,$8)',
      [x.campaign_id,x.event_type,x.title,x.message,x.actor_name,x.outcome,x.player_visible,x.details]);
   }
  };
  runInNewContext(clip(app,'function expertSkillSpecialMax(','function scheduleSkillConfirmation()')+'\n'
    +clip(app,'function scheduleSkillConfirmation(','async function awardCharacterErfItem(')+'\n'
    +clip(app,'function renderResolvedSkillRoll(','let skillRollPress=')+'\n'
    +clip(journal,'async function jRecord(ev){','function jOpen(){')+'\n'
    +'this.feed=handleSkillDieResult; this.write=jRecord;',browser);
  browser.window.aleaJournalRecord=x=>writes.push(browser.write(x));
  const actor=async sid=>{
   await db.exec('reset role;');
   await db.query("update public.game_sessions set status=case when id=$1 then 'active' else 'completed' end",[sid]);
   await as('authenticated',player);
  };
  const roll=async (initial=1,control=7,target=12)=>{
   const ctx={target,skillId:'sparra',skillName:'Spåra'};
   const before=writes.length;
   browser.feed(ctx,initial);
   if(ctx.skillPhase==='confirm'){
    expect(writes.length).toBe(before);
    browser.feed(ctx,control);
   }
   expect(writes.length).toBe(before+1);
   await writes.at(-1);
  };
  const projection=async()=>{await as('authenticated',gm); return stat()};
  const expected=(tier,n,maximum)=>[{honor_id:honor,best_tier:tier,qualifying_meetings:n,best_meeting_count:maximum}];
  await actor(first);
  await roll();
  await roll(2,7); // special, excluded
  await roll(1,19); // ordinary success, excluded
  expect(await stat()).toEqual([]); // player cannot read projection (same campaign, own character)
  expect(await projection()).toEqual([]);
  await actor(first);
  await roll(1,0,20); // high CL resolves perfect immediately, no second event
  expect(await projection()).toEqual(expected('bronze',1,2));
  await actor(second);
  for(let i=0;i<5;i++)await roll();
  expect(await projection()).toEqual(expected('gold',2,5));
  expect(await projection()).toEqual(expected('gold',2,5)); // reread is idempotent
  await actor(third);
  browser.diceJournalContext.character_id=otherCharacter;
  await roll();await roll();
  browser.diceJournalContext.character_id=character;
  await roll(); // cannot combine with Astrid's rolls
  await actor(null);
  await roll(); await roll(); // two perfect rolls outside meetings don't qualify
  expect(await projection()).toEqual(expected('gold',2,5));
  await db.exec('reset role;');
  const removed=(await db.query("select id from public.chronicle_events where session_id=$1 and payload#>>'{result,outcome}'='perfect' order by id desc limit 1",[second])).rows[0].id;
  await db.query("insert into public.chronicle_events(campaign_id,event_type,occurred_at,corrects_event_id,payload) values ($1,'play.event_correction',now(),$2,'{}')",[campaign,removed]);
  expect(await projection()).toEqual(expected('silver',2,4));
  const {rows:events}=await db.query('select * from public.chronicle_events');
  expect(projectPerfektionisten(events,character,campaign)).toEqual({bestTier:'silver',qualifyingMeetings:2,bestMeetingCount:4});
  expect((await db.query('select * from public.chronicle_preview_perfektionisten($1,$2)',[character,otherCampaign])).rows).toEqual([]);
  await as('anon','');
  await expect(stat()).rejects.toThrow(/permission denied/);
  await db.exec('reset role;');
  expect((await db.query('select * from public.honor_grants')).rows).toEqual([{honor_id:honor,character_id:character}]);
 }finally{await db.close()}
},30_000);
