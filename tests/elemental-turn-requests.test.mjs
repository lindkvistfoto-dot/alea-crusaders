import {PGlite} from '@electric-sql/pglite';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const sql=readFileSync(new URL('../supabase/migrations/20261207161000_elemental_turn_requests.sql',import.meta.url),'utf8');
const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const embed=readFileSync(new URL('../features/map/adventure-encounter.js',import.meta.url),'utf8');
let db,owner,other,gm,outsider,campaign,combat,caster,actor,foe,hidden,npc;
const args=(id,cmd={kind:'move',q:1,r:1},a=actor,round=1)=>[id,a,round,0,1,6,JSON.stringify(cmd)];
const submit=(...a)=>db.query('select public.request_elemental_turn($1,$2,$3,$4,$5,$6,$7) as reply',args(...a)).then(r=>r.rows[0].reply);
const claim=()=>db.query('select public.claim_elemental_turn($1) as claim',[combat]).then(r=>r.rows[0].claim);
const read=id=>db.query('select public.read_elemental_turn($1) as status',[id]).then(r=>r.rows[0].status);
const finish=(id,status)=>db.query('select public.finish_elemental_turn($1,$2) as ok',[id,status]).then(r=>r.rows[0].ok);
const identity=id=>db.query("select set_config('app.uid',$1,false)",[id]);
const own=()=>db.query('select id from public.read_owned_elemental_actors($1)',[combat]).then(r=>r.rows.map(x=>x.id));

describe('elemental requests, server permissions',()=>{
 beforeEach(async()=>{
  db=new PGlite();
  [owner,other,gm,outsider,campaign,combat,caster,actor,foe,hidden,npc]=Array.from({length:11},()=>randomUUID());
  await db.exec(`
   create role anon;create role authenticated;create schema auth;create schema private;
   create table public.fixture_members(campaign_id uuid,user_id uuid,role text);
   create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('app.uid',true),'')::uuid $$;
   create function private.is_campaign_member(c uuid) returns boolean language sql stable as $$
    select exists(select from public.fixture_members where campaign_id=c and user_id=auth.uid()) $$;
   create function private.is_campaign_gm(c uuid) returns boolean language sql stable as $$
    select exists(select from public.fixture_members where campaign_id=c and user_id=auth.uid() and role='gm') $$;
   create function private.is_admin() returns boolean language sql immutable as $$ select false $$;
   create table public.characters(id uuid primary key,campaign_id uuid,owner_id uuid);
   create table public.campaign_npcs(id uuid primary key,campaign_id uuid,npc_key text);
   create table public.combat_instances(id uuid primary key,campaign_id uuid,round_number int,status text,phase text,active_actor_id uuid,settings jsonb,map_id uuid,session_id uuid);
   create table public.combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,
    source_instance_key text,controller_user_id uuid,sort_order int,q int,r int,movement_remaining numeric,status text,
    visible_to_players boolean,state jsonb);
   create table public.adventure_map_figures(id uuid,map_id uuid,session_id uuid,q int,r int);
   create table public.campaign_maps(id uuid);
   create function private.adventure_check_path(m campaign_maps,f adventure_map_figures,p jsonb)
    returns void language plpgsql as $$
    begin
     if (f.q,f.r) is distinct from (0,1) or p is distinct from '[[1,1]]'::jsonb then
      raise exception 'Fixture rejected route';
     end if;
    end $$;
   create function public.alea_move_multhex(uid uuid,q int,r int,remaining numeric,path jsonb)
    returns jsonb language sql as $$select jsonb_build_object('id',uid,'q',q,'r',r,'path',path)$$;
  `);
  await db.exec(sql);
  for(const [u,role] of [[owner,'player'],[other,'player'],[gm,'gm']])
   await db.query('insert into fixture_members values($1,$2,$3)',[campaign,u,role]);
  await db.query('insert into characters values($1,$2,$1)',[owner,campaign]);
  await db.query('insert into campaign_npcs values($1,$2,$3)',[npc,campaign,'eldsalamander_frammanad']);
  await db.query("insert into campaign_maps values($1)",[combat]);
  await db.query("insert into combat_instances values($1,$2,1,'active','movement',$3,'{\"origin\":\"adventure\"}',$1,$1)",[combat,campaign,actor]);
  for(const [id,type,source,key,user,visible,state] of [
   [caster,'character',owner,'caster',owner,true,{}],
   [actor,'npc',npc,'summon:fixture',owner,true,{summon_controller:'summoner',summon_template_key:'eldsalamander_frammanad',summoner_id:caster}],
   [foe,'monster',foe,'foo',null,true,{}],
   [hidden,'monster',hidden,'bar',null,false,{}]
  ])await db.query("insert into combatants values($1,$2,$3,$4,$5,$6,$7,1,0,1,6,'active',$8,$9)",[id,combat,campaign,type,source,key,user,visible,JSON.stringify(state)]);
  await db.exec('set role authenticated');
 },20000);
 afterEach(async()=>db?.close());
 it('grants the summoner requests and owns-row reads, but never direct combat or queue updates',async()=>{
  await identity(owner); const id=randomUUID();
  expect(await own()).toEqual([actor]);
  expect(await submit(id)).toEqual({id,status:'pending'});
  expect(await submit(id)).toEqual({id,status:'pending'});
  await expect(submit(id,{kind:'end'})).rejects.toMatchObject({code:'22023'});
  await expect(submit(randomUUID())).rejects.toMatchObject({code:'23505'});
  await expect(db.query('update elemental_turn_requests set status=\'claimed\'')).rejects.toMatchObject({code:'42501'});
  await expect(db.query('update combatants set q=1')).rejects.toMatchObject({code:'42501'});
  await expect(claim()).rejects.toMatchObject({code:'42501'});
  expect(await finish(id,'done')).toBe(false);
  await identity(other);
  expect(await own()).toEqual([]);
  expect(await read(id)).toBeNull();
  await expect(submit(randomUUID())).rejects.toMatchObject({code:'42501'});
  await identity(outsider); await expect(submit(randomUUID())).rejects.toMatchObject({code:'42501'});
  await identity(gm);
  expect(await claim()).toMatchObject({id,actor_id:actor,command:{kind:'move',q:1,r:1}});
  expect(await claim()).toBeNull();
  expect(await finish(id,'done')).toBe(true);
  expect(await finish(id,'done')).toBe(false);
  await identity(owner);
  expect(await read(id)).toBe('done');
 });
 it('rejects a wrong round, a hidden target, arbitrary actor and raw write fields',async()=>{
  await identity(owner);
  await expect(submit(randomUUID(),{kind:'end'},actor,2)).rejects.toMatchObject({code:'40001'});
  await expect(submit(randomUUID(),{kind:'end'},caster)).rejects.toMatchObject({code:'42501'});
  await expect(submit(randomUUID(),{kind:'attack',target:hidden,weapon:'foo'})).rejects.toMatchObject({code:'22023'});
  await expect(submit(randomUUID(),{kind:'move',q:1,r:1,kp:1})).rejects.toMatchObject({code:'22023'});
  const id=randomUUID();expect(await submit(id,{kind:'attack',target:foe,weapon:'foo'})).toMatchObject({id,status:'pending'});
  await db.exec('reset role; update combat_instances set round_number=2; set role authenticated');
  await identity(gm);
  expect(await claim()).toBeNull();
  await identity(owner);expect(await read(id)).toBe('rejected');
 });
 it('overview-map movement still requires SL and validates the entire route before the native move',async()=>{
  const move=path=>db.query('select public.move_adventure_combatant($1,0,1,6,$2) as moved',[actor,JSON.stringify(path)]);
  await identity(owner);await expect(move([{q:1,r:1}])).rejects.toMatchObject({code:'42501'});
  await identity(gm);expect((await move([{q:1,r:1}])).rows[0].moved).toMatchObject({id:actor});
  await expect(move([{q:2,r:1}])).rejects.toThrow('Fixture rejected route');
 });
 it('does not requeue an uncertain attack in the same round',async()=>{
  await identity(owner); const id=randomUUID(); await submit(id,{kind:'attack',target:foe,weapon:'foo'});
  await identity(gm);expect(await claim()).toMatchObject({id});expect(await finish(id,'review')).toBe(true);
  await identity(owner);expect(await read(id)).toBe('review');
  await expect(submit(randomUUID())).rejects.toMatchObject({code:'55000'});
 });
 it.each(['sylf_frammanad','gnom_frammanad','undin_frammanad'])('accepts the other registered elemental %s',async key=>{
  await db.exec('reset role');
  await db.query('update campaign_npcs set npc_key=$1',[key]);
  await db.query("update combatants set state=jsonb_set(state,'{summon_template_key}',to_jsonb($1::text)) where id=$2",[key,actor]);
  await db.exec('set role authenticated');
  await identity(owner);expect(await own()).toEqual([actor]);expect(await submit(randomUUID())).toMatchObject({status:'pending'});
 });
});
it('shows controls for the owner and keeps a separate SL control, without widening the battle map queries',()=>{
 const start=runtime.indexOf('let elementalRelayCombat='),end=runtime.indexOf('function combatSummonerName(');
 let id='user',isGm=false;
 const actor={id:'a',source_type:'npc',visible_to_players:true,source_instance_key:'summon:abc',controller_user_id:'user',name_snapshot:'Eldsalamander',
   state:{summon_controller:'summoner',summoner_id:'lyra',summon_template_key:'eldsalamander_frammanad'}};
 const env={activeUser:()=>({id}),combatCanManage:()=>isGm,combatIsActiveTurn:()=>true,
  activeCombat:{id:'b',status:'active',phase:'movement'},ELEMENTAL_SUMMON_TEMPLATES:{ELD:{key:'eldsalamander_frammanad'}},
  combatPendingAntimagic:()=>false,combatPendingParryOpportunity:()=>false,combatCannotAct:()=>false,
  combatMovementHasUsedMoreThanHalf:()=>false,combatHasUnusedAction:()=>false,escAttr:String};
 runInNewContext(runtime.slice(start,end),env);
 expect(env.elementalTurnPanelHtml(actor)).toContain('Du styr Eldsalamander');
 id='other';expect(env.elementalTurnPanelHtml(actor)).toBe('');
 isGm=true;expect(env.elementalTurnPanelHtml(actor)).toContain('Tillåt spelarstyrning');
 expect(embed).toContain("'rpc/read_owned_elemental_actors'");
 expect(embed).toContain("+'&visible_to_players=eq.true&source_instance_key=in.('");
});
