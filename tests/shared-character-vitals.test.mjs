import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {mergeVitals,projectVitals} from '../features/character/vitals.js';

const migration=readFileSync(new URL('../supabase/migrations/20261209211500_shared_character_vitals.sql',import.meta.url),'utf8');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');

it('merges just the changed resources and keeps unsaved sheet edits dirty',()=>{
 const live={KP:11,PSY:13,KPmax:11,PSYmax:13};
 const c={live:{...live,PSY:12,coins:20},skills:['new']};
 const old=JSON.stringify({data:{live,skills:[]}});
 const next=mergeVitals(c,old,{...live,KP:6,vitalRevision:2});
 expect(c.live).toMatchObject({KP:6,PSY:12,coins:20,vitalRevision:2});
 expect(JSON.parse(next.fingerprint).data).toEqual({live:{...live,KP:6,vitalRevision:2},skills:[]});
 expect(next.conflict).toBe(false);
 expect(mergeVitals(c,next.fingerprint,{...live,vitalRevision:1})).toBeNull();
 expect(mergeVitals(c,next.fingerprint,{...live,KP:3,PSY:10,vitalRevision:3}).conflict).toBe(true);
 expect(c.live).toMatchObject({KP:3,PSY:10,coins:20});
});
it('updates the live actor, preserving reserve status and independent creatures',()=>{
 const actor={source_type:'character',current_kp:3,status:'active'};
 const zero={KP:0,PSY:4,KPmax:11,PSYmax:13};
 expect(projectVitals(actor,zero)).toBe(true);
 expect(actor).toMatchObject({current_kp:0,current_psy:4,status:'dead'});
 expect(projectVitals(actor,zero)).toBe(false);
 projectVitals(actor,{...zero,KP:5});
 expect(actor.status).toBe('active');
 actor.status='removed';projectVitals(actor,zero);
 expect(actor.status).toBe('removed');
 actor.source_type='npc';
 expect(projectVitals(actor,{...zero,KP:7})).toBe(false);
});

it('lets Kandra compare restored game values while preserving stale-write protection',async()=>{
 const reset=readFileSync(new URL('../ops/kandra/reset.sql',import.meta.url),'utf8');
 const comparator=reset.slice(reset.indexOf('create or replace function kandra.semantic('),reset.indexOf('create or replace function kandra.fingerprint')).trim();
 expect(migration).toContain(comparator);
 const db=new PGlite();
 try{
  await db.exec('create schema kandra;'+comparator);
  const equal=async(a,b)=>(await db.query('select kandra.semantic($1)=kandra.semantic($2) as ok',
   [JSON.stringify([a]),JSON.stringify([b])])).rows[0].ok;
  const old={data:{live:{KP:9,PSY:7}}};
  expect(await equal(old,{data:{live:{KP:9,PSY:7,vitalRevision:42}}})).toBe(true);
  expect(await equal(old,{data:{live:{KP:8,PSY:7,vitalRevision:42}}})).toBe(false);
  expect(await equal(old,{data:{live:{KP:9,PSY:6,vitalRevision:42}}})).toBe(false);
  expect(await equal({id:1},{id:1,award_tier:null})).toBe(true);
  expect(await equal({id:1},{id:1,award_tier:'gold'})).toBe(false);
 }finally{await db.close();}
},30000);

it('enforces a shared sheet across combat, rest and later fights without touching history or templates',async()=>{
 const db=new PGlite();
 const [camp,hero,old,fight,next,actor,template,figure]=[1,2,3,4,5,6,7,8].map(uuid);
 const rows=async(sql)=>(await db.query(sql)).rows;
 const sheet=async()=>(await rows('select data from characters'))[0].data;
 const get=async(id)=>(await rows("select current_kp,current_psy,status from combatants where id='"+id+"'"))[0];
 try{
  await db.exec(`
   create schema private;
   create role anon;create role authenticated;
   create publication supabase_realtime;
   create table characters(id uuid primary key,campaign_id uuid,data jsonb);
   create table combat_instances(id uuid primary key,campaign_id uuid,status text,settings jsonb default '{"origin":"adventure"}');
   create table combatants(id uuid primary key,campaign_id uuid,combat_id uuid,source_type text,source_id uuid,
    source_instance_key text,status text,current_kp int,max_kp int,current_psy int,max_psy int,state jsonb default '{}',visible_to_players boolean default true);
   create function private.adventure_board_changed() returns trigger language plpgsql as 'begin return null; end';
   grant select,update on characters to authenticated;
   insert into characters values ('${hero}','${camp}','{"live":{"KP":11,"KPmax":11,"PSY":13,"PSYmax":13,"heroPoints":3},"gear":"keep"}');
   insert into combat_instances(id,campaign_id,status) values ('${old}','${camp}','completed'),('${fight}','${camp}','active');
   insert into combatants values ('${uuid(9)}','${camp}','${old}','character','${hero}',null,'active',9,11,12,13,'{}'),
    ('${actor}','${camp}','${fight}','character','${hero}',null,'active',3,11,10,13,'{}');
  `);
  // The deploy runner can send a single statement outside an explicit transaction.
  await db.query(migration);
  expect(await sheet()).toMatchObject({live:{KP:3,PSY:10,heroPoints:3},gear:'keep'});
  expect((await rows('select previous_live from private.vital_cutover'))[0].previous_live.KP).toBe(11);
  const stale=await sheet();
  await db.exec("update combatants set current_kp=0,current_psy=7 where id='"+actor+"'");
  expect((await sheet()).live).toMatchObject({KP:0,PSY:7});
  expect((await get(actor)).status).toBe('dead');
  await db.exec('set role authenticated');
  await expect(db.query('update characters set data=$1',[JSON.stringify(stale)])).rejects.toThrow(/ALEA_VITAL_CONFLICT/);
  await expect(db.exec('delete from character_vital_signals')).rejects.toThrow();
  await db.exec(`update characters set data=jsonb_set(data,'{live,KP}','5');reset role;`);
  expect(await get(actor)).toEqual({current_kp:5,current_psy:7,status:'active'});
  expect((await get(uuid(9))).current_kp).toBe(9);
  const place=(id,battle,type,source,instance,kp)=>db.exec(`insert into combatants values
    ('${id}','${camp}','${battle}','${type}','${source}','${instance}','active',${kp},11,10,13,'{}')`);
  await place(uuid(10),fight,'npc',template,figure,10);
  await db.exec("update combatants set current_kp=2 where id='"+uuid(10)+"'");
  await db.exec(`update combat_instances set status='completed' where id='${fight}';
    update characters set data=jsonb_set(data,'{live,PSY}','9');
    insert into combat_instances(id,campaign_id,status) values('${next}','${camp}','active');`);
  expect((await get(actor)).current_psy).toBe(7);
  await expect(db.exec("update combatants set current_kp=1 where id='"+actor+"'")).rejects.toThrow(/avslutad/);
  await place(uuid(11),next,'character',hero,uuid(100),11);
  expect(await get(uuid(11))).toMatchObject({current_kp:5,current_psy:9});
  await place(uuid(12),next,'npc',template,figure,10);
  await place(uuid(13),next,'npc',template,uuid(200),10);
  expect((await get(uuid(12))).current_kp).toBe(2);
  expect((await get(uuid(13))).current_kp).toBe(10);
  expect((await sheet()).live.KP).toBe(5);
 }finally{await db.close();}
},30000);
