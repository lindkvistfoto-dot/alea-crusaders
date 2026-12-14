import {readFileSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {afterAll,beforeAll,expect,test} from 'vitest';

const folder=new URL('../supabase/migrations/',import.meta.url);
const live=readFileSync(new URL(readdirSync(folder).find(f=>f.endsWith('_live_battle_reports_and_steps.sql')),folder),'utf8');
const migration=live.split('-- LIVE section: battle_report_character_cards')[1].split('-- LIVE section: chronicle_walked_steps')[0];
const base=live.split('-- LIVE section: battle_reports')[1].split('-- LIVE section: battle_report_character_cards')[0];
const part=(source,a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const uuid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const [campaign,other,meeting,later,hero,foe,heroActor,foeActor]=[1,2,3,4,5,6,7,8].map(uuid);
let db;
const query=async(q,args)=>(await db.query(q,args)).rows;
const turn=(id,scope=0,c=campaign)=>query("select public.battle_report($1,'character_cards',$2,$3) as value",[c,id,scope]).then(r=>r[0].value);

beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`
   create role authenticated; create role anon; create role service_role;
   create schema private; create schema auth;
   grant usage on schema private to authenticated;
   create function auth.uid() returns uuid language sql stable as $$
     select nullif(current_setting('app.user',true),'')::uuid $$;
   create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$ select false $$;
   create function private.is_admin() returns boolean language sql stable as $$ select false $$;
   create function private.is_replaced_kandra_combat(uuid) returns boolean language sql stable as $$ select coalesce($1='${uuid(16)}',false) $$;
   create table private.group_endings(sequence bigint generated always as identity primary key,campaign_id uuid,
     session_id uuid,combat_id uuid unique,published_at timestamptz default now(),audience uuid[],closing_admin uuid,
     message text,reason text,rounds int,facts bigint[],report jsonb,awards jsonb default '[]');
   create function private.can_read_ending(e private.group_endings) returns boolean language sql stable as $$
     select auth.uid()=any(e.audience) and not private.is_replaced_kandra_combat(e.combat_id) $$;
   create table private.ending_dismissals(ending bigint,reader uuid,unique(ending,reader));
   create table public.characters(id uuid primary key,campaign_id uuid,is_npc bool default false,data jsonb default '{}');
   create table public.combatants(id uuid,combat_id uuid,campaign_id uuid,source_type text,source_id uuid);
   alter table public.combatants add column visible_to_players bool default true,add column status text default 'active',
     add column side text default 'heroes',add column state jsonb default '{}',add column source_instance_key text,
     add column q integer,add column r integer,add column name_snapshot text,add column current_kp int,add column max_kp int;
   create table public.combat_instances(id uuid,campaign_id uuid,name text,settings jsonb,session_id uuid,status text,map_id uuid,round_number int);
   create table public.game_sessions(id uuid,campaign_id uuid,status text);
   create table public.campaign_maps(id uuid,campaign_id uuid,player_visible bool,fully_revealed bool,name text);
   create table public.adventure_map_figures(id uuid,map_id uuid,session_id uuid,campaign_id uuid,player_visible bool,q int,r int);
   create table public.combat_actions(id uuid,combat_id uuid,campaign_id uuid,player_visible bool);
   create function private.adventure_motion_visible(uuid,uuid,jsonb) returns bool language sql as $$ select true $$;
   create function private.adventure_figure_discovered(uuid,uuid,int,int) returns bool language sql as $$ select true $$;
   create function private.ending_audience(uuid,uuid) returns uuid[] language sql as $$ select array[auth.uid()] $$;
   create function private.ending_awards(uuid,uuid,uuid,uuid[],bigint[]) returns jsonb language sql as $$ select '[]'::jsonb $$;
   create table public.combat_log(id bigint,combat_id uuid,campaign_id uuid,round_number int,message text);
   create table public.chronicle_effective_events(id bigint,campaign_id uuid,session_id uuid,combat_id uuid,source_event_id bigint,
     event_type text,payload jsonb,round_number int,actor_name text,target_name text,actor_source_id uuid,
     target_source_id uuid,actor_source_type text,target_source_type text,target_combatant_id uuid,source_action_id uuid,actor_combatant_id uuid);
   create table public.honor_grants(id uuid,character_id uuid,honor_id uuid,award_tier text,earned_gold_stars int,
     revoked_at timestamptz,source_event_id text,devastating_blow_combat_id uuid);
   create table public.honor_definitions(id uuid,category text,status text,visibility text,campaign_id uuid);
   create table public.chronicle_bane_bindings(rule_key text,honor_id uuid);
   create table public.chronicle_bane_rules(rule_key text,race_key text,bronze int,silver int,gold int);
   create function private.battle_stars(e private.group_endings) returns table(grant_id uuid,level int)
     language sql as $$select null::uuid,0 where false$$;
   insert into public.characters values ('${hero}','${campaign}',false,'{"heroClassProfile":"astrid"}');
   select set_config('app.user','${uuid(30)}',false);
 `);
 await db.exec(part(base,'create function private.report_amount','-- Bane grants'));
 await db.exec(migration);
 await db.exec(part(base,'create function public.battle_report','revoke all on function private.can_read_ending'));
 await db.exec("revoke all on function public.battle_report(uuid,text,bigint,integer) from public; grant execute on function public.battle_report(uuid,text,bigint,integer),private.report_action(uuid,text,bigint,integer) to authenticated;");
 const report={characterCards:[{id:hero,name:'Astrid',hero:'astrid',kp:14,max:18}]};
 const legacy={heroes:[{name:'Astrid',kp:14,max:18}]};
 const fights=[
   [11,campaign,meeting,[1,2,3,6,8],report,uuid(30)],
   [12,campaign,meeting,[11],report,uuid(30)],
   [13,campaign,later,[21],report,uuid(30)],
   [14,campaign,meeting,[31],report,uuid(99)],
   [15,other,meeting,[41],report,uuid(30)],
   [16,campaign,meeting,[51],report,uuid(30)],
   [17,campaign,later,[61],legacy,uuid(30)]
 ];
 for(const [id,c,s,facts,r,reader] of fights){
   await query('insert into private.group_endings(campaign_id,session_id,combat_id,audience,facts,report) values($1,$2,$3,$4::uuid[],$5::bigint[],$6)',[c,s,uuid(id),[reader],facts,r]);
   await query("insert into public.combatants(id,combat_id,campaign_id,source_type,source_id) values($1,$2,$3,'character',$4)",[heroActor,uuid(id),c,hero]);
 }
 async function fact(id,fight,type,{parent=null,damage=0,by=hero,against=foe,key='sword',label='Svärd',target=foeActor,outcome='success'}={}){
   const f=fights.find(a=>a[0]===fight),[_,c,s]=f;
   const hit={kp_before:100,kp_after:100-damage,gross_damage:damage+4};
   const result={outcome,weapon_name:label,...(damage?{damage:hit}:{})};
   const payload={result,weapon_key:key,spell_key:key,spell_name:label};
   if(type==='spell_target')payload.target_result={damage:hit};
   await query(`insert into public.chronicle_effective_events(id,campaign_id,session_id,combat_id,source_event_id,event_type,payload,
     round_number,actor_name,target_name,actor_source_id,target_source_id,actor_source_type,target_source_type,target_combatant_id)
     values($1,$2,$3,$4,$5,$6,$7,1,$8,$9,$10,$11,$12,$13,$14)`,
    [id,c,s,uuid(fight),parent,'combat.'+type,payload,by===hero?'Astrid':'Fiende',against===hero?'Astrid':'Fiende',
     by,against,by===hero?'character':'monster',against===hero?'character':'monster',target]);
 }
 await fact(1,11,'attack_resolved',{damage:12});
 await fact(2,11,'spell_resolved',{damage:14,key:'fire',label:'Eld'});
 await fact(4,11,'spell_target',{parent:2,damage:5});
 await fact(5,11,'spell_target',{parent:2,damage:7});
 await fact(3,11,'attack_resolved',{damage:3,by:foe,against:hero,target:heroActor});
 await fact(6,11,'attack_resolved',{outcome:'fail'});
 await fact(7,11,'defeat',{parent:1});
 await fact(9,11,'defeat',{parent:2});
 await fact(8,11,'parry_resolved',{outcome:'success'});
 await fact(10,11,'attack_resolved',{damage:90}); // not admitted (even same actor)
 await fact(11,12,'attack_resolved',{damage:26,key:'axe',label:'Yxa'});
 await fact(21,13,'attack_resolved',{damage:30});
 for(const [id,fight] of [[31,14],[41,15],[51,16]])await fact(id,fight,'attack_resolved',{damage:99});
 await fact(61,17,'attack_resolved',{damage:2});
 await db.exec('set role authenticated');
},30000);
afterAll(async()=>db?.close());

test('three scopes use only authorized combat facts, deduplicate defeats and split multi-target damage',async()=>{
 const [battle]=await turn(1);
 expect(battle).not.toHaveProperty('id');
 expect(battle).toMatchObject({name:'Astrid',hero:'astrid',stats:{attacks:2,hits:1,parries:1,spells:1,
  maxHit:12,damageGiven:24,damageTaken:3,defeats:1,maxBattleDefeats:1}});
 expect((await turn(1,1))[0].stats).toMatchObject({damageGiven:50,maxBattleDamage:26});
 expect((await turn(1,2))[0].stats).toMatchObject({damageGiven:82,maxHit:30,maxBattleDamage:30,
  weapons:[{name:'Svärd',uses:4},{name:'Yxa',uses:1}],spellsUsed:[{name:'Eld',uses:1}]});
});

test('rejects denied, cross-campaign and invalid requests; safely resolves old unambiguous identity without pose',async()=>{
 expect(await turn(4)).toBeNull();
 expect(await turn(1,0,other)).toBeNull();
 expect(await turn(1,3)).toBeNull();
 expect((await turn(7))[0]).toMatchObject({name:'Astrid',stats:{damageGiven:2}});
 expect((await turn(7))[0]).not.toHaveProperty('hero');
});

test('returns varied highlights, not repeated defeats from the same category',async()=>{
 const [{value}]=await query("select public.battle_report($1,'read',1) as value",[campaign]);
 expect(value.report.characterCards).toBeUndefined();
 expect(value.highlights.map(x=>x.kind)).toContain('combat.parry_resolved');
 expect(value.highlights).toHaveLength(3);
 expect(value.highlights.map(x=>x.kind).filter(x=>x==='combat.defeat')).toHaveLength(1);
});


test('freezes only visible player characters and their approved profile at the close',async()=>{
 await db.exec(`
   reset role;
   create trigger test_capture_ending before update of status on public.combat_instances
     for each row when(old.status='active' and new.status='completed') execute function private.capture_group_combat_ending();
   insert into public.game_sessions values ('${meeting}','${campaign}','active');
   insert into public.combat_instances(id,campaign_id,settings,session_id,status,round_number) values
     ('${uuid(80)}','${campaign}','{}','${meeting}','active',2);
   insert into public.characters values ('${uuid(81)}','${campaign}',true,'{}'),
     ('${uuid(82)}','${campaign}',false,'{}');
   insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,name_snapshot,visible_to_players,current_kp,max_kp) values
     ('${uuid(83)}','${uuid(80)}','${campaign}','character','${hero}','Astrid',true,11,18),
     ('${uuid(84)}','${uuid(80)}','${campaign}','character','${uuid(81)}','SLP',true,4,4),
     ('${uuid(85)}','${uuid(80)}','${campaign}','character','${uuid(82)}','Dold RP',false,8,8);
   update public.combat_instances set status='completed' where id='${uuid(80)}';
   update public.characters set data='{"heroClassProfile":"evalin"}' where id='${hero}';
   set role authenticated;
 `);
 const cards=await turn(8);
 expect(cards.map(({name,hero,kp})=>({name,hero,kp}))).toEqual([{name:'Astrid',hero:'astrid',kp:11}]);
});

test('meeting cards use only published awards for the exact character ID',async()=>{
 const badge=uuid(90),grant=uuid(91),otherGrant=uuid(92),otherCharacter=uuid(93);
 await db.exec(`
   reset role;
   insert into public.honor_definitions values ('${badge}','badge','active','public','${campaign}');
   insert into public.characters values ('${otherCharacter}','${campaign}',false,'{}');
   insert into public.honor_grants values ('${grant}','${hero}','${badge}','bronze',1,null,null,null),
      ('${otherGrant}','${otherCharacter}','${badge}','silver',2,null,null,null);
   insert into private.group_endings(campaign_id,session_id,audience,facts,report,awards) values
     ('${campaign}','${meeting}',array['${uuid(30)}'::uuid],'{}','{}',
     '[{"id":"${grant}","character":"${hero}","recipient":"Astrid","title":"Skelettbane","definition":"${badge}","tier":"bronze"},
       {"id":"${otherGrant}","character":"${otherCharacter}","recipient":"Astrid","title":"Skelettbane","definition":"${badge}","tier":"silver"}]');
   set role authenticated;
 `);
 const [card]=await turn(1,1);
 expect(card.stats.awards).toHaveLength(1);
 expect(card.stats.awards[0]).toMatchObject({title:'Skelettbane',tier:'bronze'});
 expect(card.stats.awards[0].character).toBeUndefined();
 expect((await turn(1,2))[0].stats.awards).toHaveLength(0);
});
