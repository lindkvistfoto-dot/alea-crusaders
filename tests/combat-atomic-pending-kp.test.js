import {afterEach,beforeEach,describe,it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const base=readFileSync(new URL('../supabase/migrations/20261030091654_development_schema_baseline.sql',import.meta.url),'utf8');
const ledger=readFileSync(new URL('../supabase/migrations/20261204050000_chronicle_detailed_event_ledger.sql',import.meta.url),'utf8');
const sql=readFileSync(new URL('../supabase/migrations/20261207000055_combat_atomic_pending_kp.sql',import.meta.url),'utf8');
const fence=readFileSync(new URL('../supabase/migrations/20261207000050_combat_atomic_kp_pilot_fence.sql',import.meta.url),'utf8');
function definition(name){
 const i=base.indexOf('CREATE TABLE IF NOT EXISTS "public"."' + name + '" (');
 return base.slice(i,base.indexOf('\n);',i)+3)
}
let db,gm,player,campaign,otherCampaign,fight,foreignFight,hero,victim,foreignVictim,action;
const damage={spell_damage:false,weapon_damage_value:6,damage_bonus_value:0,armor_original_absorption:2,effect_protection:0,net_damage:999};
const hit={label:'Mage'};const hitPayload={damage,hit_location:hit};
let revision;
beforeEach(async()=>{
 db=new PGlite();
 [gm,player,campaign,otherCampaign,fight,foreignFight,hero,victim,foreignVictim,action]=Array.from({length:10},randomUUID);
 await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema private;
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('fixture.uid',true),'')::uuid $$;
 create function private.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;
 create function private.is_admin() returns bool language sql stable as $$ select false $$;
 create function private.is_campaign_gm(uuid) returns bool language sql stable as $$
 select auth.uid() = '${gm}'::uuid and $1='${campaign}'::uuid $$;
 ${['combat_instances','combatants','combat_actions','combat_log'].map(definition).join('\n')}
 alter table public.combat_log alter column id add generated always as identity;
 alter table public.combat_instances add primary key(id);
 alter table public.combat_instances add column if not exists session_id uuid;
 alter table public.combatants add primary key(id);
 alter table public.combat_actions add primary key(id);
 create trigger combat_actions_updated_at before update on public.combat_actions for each row execute function private.set_updated_at();
 create table public.campaigns(id uuid primary key);
 insert into public.campaigns values ('${campaign}'),('${otherCampaign}');
 create table public.game_sessions(id uuid primary key,campaign_id uuid,status text,session_date date);
 create table public.campaign_monsters(id uuid primary key,campaign_id uuid,monster_key text,monster_type text,race text);
 insert into public.campaign_monsters values ('${victim}','${campaign}','bone-sentinel','undead','Skelett');
 grant usage on schema auth,public to authenticated,anon;
 insert into public.combat_instances(id,campaign_id,name,status,phase,round_number,active_actor_id)
 values ('${fight}','${campaign}','Prov','active','movement',2,'${hero}'), ('${foreignFight}','${otherCampaign}','Extern','active','movement',2,null);
 insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,name_snapshot,side,q,r,current_kp,max_kp,movement_max,movement_remaining,visible_to_players)
 values ('${hero}','${fight}','${campaign}','character','${hero}','Astrid','heroes',4,4,12,18,18,18,true),
 ('${victim}','${fight}','${campaign}','monster','${victim}','Vakt','enemies',5,4,18,18,18,18,true),
 ('${foreignVictim}','${foreignFight}','${otherCampaign}','monster','${foreignVictim}','Annan','enemies',5,4,18,18,18,18,false);
 ${ledger.slice(0,ledger.indexOf('create function private.chronicle_capture_session_status'))}
 ${fence}
 insert into public.combat_atomic_kp_pilot values ('${fight}');
 ${sql}
 `);
 await seed();
},12000);
afterEach(async()=>db?.close());
const ask=async(query,args=[])=> (await db.query(query,args)).rows;
const detachFixture=async()=>db.exec(`reset role; delete from public.combat_atomic_kp_pilot where combat_id='${fight}'`);
const persona=async(uid,enroll=true)=>db.exec(`reset role; ${enroll?`insert into public.combat_atomic_kp_pilot values ('${fight}') on conflict do nothing;`:''}
 set fixture.uid='${uid}';set role authenticated`);
async function seed(heal=false,act=action){
 const rows=await ask(`insert into public.combat_actions(id,combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,slot_key,source_data,result)
 values($1,$2,$3,$4,$5,2,'movement',$6,'resolved','primary',$7,$8) returning updated_at::text`,
 [act,fight,campaign,hero,victim,heal?'spell':'attack',heal?{magic_binding:{kind:'heal'}}:{mode:'melee'},heal?{success:true,healing_pending:true,healing_target_id:victim}:{success:true,outcome:'success',awaiting_parry:true,attack_mode:'melee',hit_resolved:false}]);
 revision=rows[0].updated_at;
}
async function resolve(kind='take-hit',payload=hitPayload,kp=18,req=randomUUID(),at=revision,act=action){
 const rows=await ask('select public.combat_finalize_pending_kp($1,$2,$3,$4,$5,$6) as result',[act,at,req,kind,kp,payload]);return rows[0].result
}
async function state(){
 await db.exec('reset role');return{
   kp:(await ask('select current_kp,status from public.combatants where id=$1',[victim]))[0],
   actions:(await ask('select combatant_id,action_type,result from public.combat_actions order by created_at,id')),
   logs:(await ask('select event_type,player_visible from public.combat_log order by id')),
   facts:(await ask('select event_type,target_race from public.chronicle_effective_events order by id'))
 }
}
describe('Atomisk väntande KP (ordinarie schema, ingen DEV-data)',()=>{
 it('trillar inte mellan KP/logg/handling om slutändringen misslyckas; återförsök ger exakt ett KP-utfall',async()=>{
  await db.exec(`create function public.reject_last() returns trigger language plpgsql as $$
   begin if new.result?'kp_resolution_id' then raise exception 'test: avbrott precis före skrivning';end if;return new;end $$;
   create trigger reject_last before update on public.combat_actions for each row execute function public.reject_last()`);
  const req=randomUUID();await persona(gm);
  await expect(resolve('take-hit',hitPayload,18,req)).rejects.toThrow('avbrott');
  let s=await state();expect(s.kp.current_kp).toBe(18);expect(s.logs).toEqual([]);expect(s.actions[0].result.awaiting_parry).toBe(true);
  await db.exec('drop trigger reject_last on public.combat_actions');await persona(gm);
  const saved=await resolve('take-hit',hitPayload,18,req);
  expect(saved.damage).toMatchObject({kp_before:18,kp_after:14,net_damage:4});
  expect(await resolve('take-hit',hitPayload,18,req)).toEqual(saved); // lost response after first commit
  await expect(resolve('take-hit',{...hitPayload,hit_location:{label:'Arm'}},18,req))
   .rejects.toThrow('redan använd');
  await expect(resolve('take-hit',hitPayload,14,req)).rejects.toThrow('redan använd');
  await expect(resolve('take-hit',hitPayload,14,randomUUID())).rejects.toThrow('väntar inte längre');
  s=await state();expect(s.kp.current_kp).toBe(14);expect(s.logs).toEqual([{event_type:'damage',player_visible:true}]);expect(s.facts).toEqual([{event_type:'combat.attack_resolved',target_race:'Skelett'}]);
 });
 it('blockerar gammal KP-skrivning och gammal omskrivning av kvittot endast i pilotstriden',async()=>{
   await db.exec(`grant select,update on combatants to authenticated;
      grant select,update,delete on combat_actions to authenticated;`);
   await persona(gm);
   const request=randomUUID();
   const oldWrite=()=>ask("update combatants set current_kp=current_kp-4 where id=$1",[victim]);
   const oldFinalize=()=>ask("update combat_actions set result='{}' where id=$1",[action]);
   await expect(oldWrite()).rejects.toThrow('atomiska stridsflödet');
   await expect(oldFinalize()).rejects.toThrow('atomiska stridsflödet');
   expect((await resolve('take-hit',hitPayload,18,request)).damage.kp_after).toBe(14);
   await expect(oldWrite()).rejects.toThrow('atomiska stridsflödet');
   await expect(oldFinalize()).rejects.toThrow('atomiska stridsflödet');
   await expect(ask('delete from combat_actions where id=$1',[action])).rejects.toThrow('atomiska stridsflödet');
   const s=await state();
   expect(s.kp.current_kp).toBe(14);
   expect(s.logs).toHaveLength(1);
   await ask('update combatants set current_kp=13 where id=$1',[foreignVictim]);
   expect((await ask('select current_kp from combatants where id=$1',[foreignVictim]))[0].current_kp).toBe(13);
 });
 it('två skilda legitima anfall mot samma mål tar vardera KP exakt en gång',async()=>{
   const first=randomUUID(),second=randomUUID();await persona(gm);
   expect((await resolve('take-hit',hitPayload,18,first)).damage.kp_after).toBe(14);
   await detachFixture();const next=randomUUID();await seed(false,next);
   await ask('update public.combat_instances set round_number=3 where id=$1',[fight]);
   await ask('update public.combat_actions set round_number=3 where id=$1',[next]);
   revision=(await ask('select updated_at::text from public.combat_actions where id=$1',[next]))[0].updated_at;
   await persona(gm);expect((await resolve('take-hit',hitPayload,14,second,revision,next)).damage.kp_after).toBe(10);
   expect((await resolve('take-hit',hitPayload,14,second,revision,next)).damage.kp_after).toBe(10);
   const s=await state();expect(s.logs.map(x=>x.event_type)).toEqual(['damage','damage']);expect(s.facts).toHaveLength(2)
 });
 it('HELA återupplivar exakt en gång och begränsar vid max; ny förfrågan får inte dölja ett dubbelt resultat',async()=>{
   await detachFixture();await db.exec("delete from public.combat_actions; update public.combatants set current_kp=0,status='dead' where side='enemies'");
   await seed(true);
   const req=randomUUID();await persona(gm);
   const first=await resolve('heal',{amount:19},0,req);
   expect(first).toMatchObject({healing_amount:19,healing_restored:18,kp_before:0,kp_after:18,healing_applied:true,healing_pending:false});
   expect(await resolve('heal',{amount:19},0,req)).toEqual(first);
   await expect(resolve('heal',{amount:19},18)).rejects.toThrow('väntar inte längre');
   const s=await state();expect(s.kp).toEqual({current_kp:18,status:'active'});
   expect(s.logs).toEqual([{event_type:'spell_healing_applied',player_visible:true}]);
 });
 it('läkning blir inte kvar om den färdiga handlingen inte kan sparas',async()=>{
   await detachFixture();await db.exec(`delete from public.combat_actions; update public.combatants set current_kp=3 where id='${victim}';
    create function public.reject_last() returns trigger language plpgsql as $$
      begin raise exception 'test: ingen sista skrivning';end $$;
    create trigger reject_last before update on public.combat_actions for each row execute function public.reject_last()`);
   await seed(true);const req=randomUUID();await persona(gm);
   await expect(resolve('heal',{amount:4},3,req)).rejects.toThrow('ingen sista skrivning');
   let s=await state();expect(s.kp.current_kp).toBe(3);expect(s.logs).toEqual([]);
   await db.exec('drop trigger reject_last on public.combat_actions');await persona(gm);
   expect((await resolve('heal',{amount:4},3,req)).kp_after).toBe(7);
   expect((await resolve('heal',{amount:4},3,req)).kp_after).toBe(7);
   s=await state();expect(s.kp.current_kp).toBe(7);expect(s.logs).toHaveLength(1)
 });
 it('lyckad och misslyckad parad utan extra möjlighet eller dubbellogg',async()=>{
   const p={parry:{success:false,outcome:'fail',roll:18,fv:12,item_key:'shield:test',item_name:'Sköld',item_kind:'shield'},...hitPayload};
   const req=randomUUID();await persona(gm);
   const first=await resolve('parry',p,18,req);expect(first.parry_decision).toBe('failed');
   expect(await resolve('parry',p,18,req)).toEqual(first);
   let s=await state();expect(s.kp.current_kp).toBe(14);expect(s.actions.filter(i=>i.action_type==='parry')).toHaveLength(1);
   expect(s.logs.map(x=>x.event_type)).toEqual(['damage','parry']);
   await detachFixture();await db.exec('delete from public.combat_actions;delete from public.combat_log');await seed();await persona(gm);
   const won=await resolve('parry',{parry:{...p.parry,success:true,outcome:'success',roll:9}},14);expect(won.parry_decision).toBe('parried');
   s=await state();expect(s.kp.current_kp).toBe(14);expect(s.logs.map(x=>x.event_type)).toEqual(['parry']);
 });
 it('vapnet behåller huvudhandlingen; sköldens tålighet och separata slot sparas en gång',async()=>{
   await ask("insert into combat_actions(combat_id,campaign_id,combatant_id,round_number,phase,action_type,status,slot_key,source_data) values($1,$2,$3,2,'movement','attack','resolved','primary',$4)",
     [fight,campaign,victim,{weapon_key:'kortsvard'}]);
   const p={parry:{success:true,outcome:'success',roll:9,fv:12,item_key:'shield:test',item_name:'Sköld',
     item_kind:'shield',slot:'shield_parry',shield_durability:{gross:7,abs:4,roll:2,destroyed:false}}};
   const req=randomUUID();await persona(gm);
   const initial=await resolve('parry',p,18,req);
   expect(initial.parry.shield_durability).toMatchObject({threshold:3,destroyed:true});
   expect(await resolve('parry',p,18,req)).toEqual(initial);
   const s=await state();
   expect(s.kp.current_kp).toBe(18);
   expect(s.logs).toEqual([{event_type:'parry',player_visible:true}]);
   expect(await ask("select slot_key,action_type from combat_actions where combatant_id=$1 order by slot_key",[victim])).toEqual([
     {slot_key:'primary',action_type:'attack'},{slot_key:'shield_parry',action_type:'parry'}]);

   await db.exec("reset role; grant select,delete on combat_actions to authenticated");
   await persona(gm);
   await expect(ask("delete from combat_actions where id=$1",[initial.parry_action_id])).rejects.toThrow('atomiska stridsflödet');
   await detachFixture();
   const later=randomUUID();await seed(false,later);
   await ask('update combat_instances set round_number=3 where id=$1',[fight]);
   await ask('update combat_actions set round_number=3 where id=$1',[later]);
   const laterRev=(await ask('select updated_at::text from combat_actions where id=$1',[later]))[0].updated_at;
   await persona(gm);
   await expect(resolve('parry',p,18,randomUUID(),laterRev,later)).rejects.toThrow('Skölden är redan förstörd');
 });
 it('byter inte en förberedd besvärjelse till parering utan samma uttryckligen godkända handling',async()=>{
   const [prev]=await ask("insert into combat_actions(combat_id,campaign_id,combatant_id,round_number,phase,action_type,status,slot_key,source_data) values($1,$2,$3,1,'movement','spell','planned','primary',$4) returning id",
     [fight,campaign,victim,{spell_prepared:true,casting_spell:true}]);
   const p={parry:{success:true,outcome:'success',roll:9,fv:12,item_key:'weapon:test',item_name:'Vapen',item_kind:'weapon',slot:'primary'}};
   await persona(gm);
   await expect(resolve('parry',p)).rejects.toThrow('måste uttryckligen avbrytas');
   const won=await resolve('parry',{parry:{...p.parry,replaced_preparation_id:prev.id}});
   expect(won.parry_action_id).toBe(prev.id);
   expect((await state()).kp.current_kp).toBe(18);
   expect((await ask('select round_number from combat_actions where id=$1',[prev.id]))[0].round_number).toBe(2);
 });
 it('spelare, anonym, fel kampanj och obehörigt mål kan inte ändra KP eller skriva logg',async()=>{
   await db.exec('set role anon');await expect(resolve()).rejects.toThrow('permission denied');
   await persona(player);await expect(resolve()).rejects.toThrow('Endast stridens SL');
   await detachFixture();await db.exec(`reset role;update public.combat_actions set combat_id='${foreignFight}',campaign_id='${otherCampaign}' where id='${action}'`);
   await persona(gm);await expect(resolve()).rejects.toThrow('Endast stridens SL');
   await detachFixture();await db.exec(`reset role;update public.combat_actions set combat_id='${fight}',campaign_id='${campaign}',target_combatant_id='${foreignVictim}' where id='${action}'`);
   revision=(await ask('select updated_at::text from public.combat_actions where id=$1',[action]))[0].updated_at;
   await persona(gm);await expect(resolve()).rejects.toThrow('query returned no rows');
   const s=await state();expect(s.kp.current_kp).toBe(18);expect(s.logs).toHaveLength(0)
 });
 it('ordinarie strid har kvar sitt befintliga skrivflöde och kan inte använda pilot-RPC',async()=>{
   await detachFixture(); await db.exec('set role service_role');
   await expect(ask('insert into public.combat_atomic_kp_pilot values ($1)',[fight])).rejects.toThrow('permission denied');
   await persona(gm,false);
   await expect(resolve()).rejects.toThrow('inte en atomisk teststrid');
   await db.exec('reset role');
   await ask('update public.combatants set current_kp=13 where id=$1',[victim]);
   await ask("update public.combat_actions set result='{}' where id=$1",[action]);
   const s=await state();
   expect(s.kp.current_kp).toBe(13);expect(s.actions[0].result).toEqual({});expect(s.logs).toEqual([]);
 });
 it('paused strid, föråldrat KP och skenbart resultat avvisas; dold aktör ger dold logg',async()=>{
   await db.exec("update public.combat_instances set status='paused' where campaign_id='"+campaign+"'");
   await persona(gm);await expect(resolve()).rejects.toThrow('väntar inte längre');
   await detachFixture();await db.exec(`reset role;update public.combat_instances set status='active' where id='${fight}';update public.combatants set visible_to_players=false,current_kp=4 where id='${victim}'`);
   await persona(gm);await expect(resolve()).rejects.toThrow('Målets KP har ändrats');
   await expect(resolve('take-hit',{damage:{weapon_damage_value:999}},4)).rejects.toThrow('Ingen giltig');
   const result=await resolve('take-hit',hitPayload,4);
   expect(result.damage).toMatchObject({kp_before:4,kp_after:0,net_damage:4,defeated:true});
   const s=await state();expect(s.kp).toEqual({current_kp:0,status:'dead'});expect(s.logs).toEqual([{event_type:'defeated',player_visible:false}]);
   expect(s.facts).toEqual([{event_type:'combat.attack_resolved',target_race:'Skelett'},{event_type:'combat.defeat',target_race:'Skelett'}]);
 });
});
