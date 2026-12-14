import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
it('breaks a pending cast once on damage, respects visibility, and flags fumbles without a second charge',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon;create role authenticated;create schema private;
   create table combat_instances(id uuid,campaign_id uuid,round_number int,status text);
   create table combatants(id uuid,combat_id uuid,campaign_id uuid,current_kp int,current_psy int,status text,visible_to_players boolean);
   create table combat_actions(id uuid default gen_random_uuid(),combat_id uuid,campaign_id uuid,
    combatant_id uuid,round_number int,phase text,action_type text,slot_key text,source_data jsonb,
    status text default 'planned',result jsonb,player_visible boolean default true,
    created_at timestamptz default now(),updated_at timestamptz);
   create table combat_log(id bigserial,combat_id uuid,campaign_id uuid,round_number int,phase text,
    actor_id uuid,event_type text,message text,details jsonb,player_visible boolean);
   ${sql('20261214192547_live_spell_concentration_mishaps')}
   insert into combat_instances values(gen_random_uuid(),gen_random_uuid(),3,'active');
   insert into combatants select gen_random_uuid(),id,campaign_id,10,6,'active',false from combat_instances;
   insert into combat_actions(combat_id,campaign_id,combatant_id,round_number,phase,action_type,slot_key,source_data)
    select combat_id,campaign_id,id,2,'magic','spell','primary','{"action_key":"spell_cast","casting_spell":true,"effect_grade":3}' from combatants;
  `);
  const row=async sql=>(await db.query(sql)).rows[0];
  const check=async(kp,psy,status,count)=>{
   expect(await row('select current_kp,current_psy,a.status,(select count(*)::int from combat_log) as n from combatants c, combat_actions a'))
    .toEqual({current_kp:kp,current_psy:psy,status,n:count});
  };
  await db.exec('update combatants set current_kp=10;');
  await check(10,6,'planned',0);
  for(const sql of [
   "update combat_actions set source_data=source_data||'{\"magic_casting\":{\"quick\":true}}'",
   "update combat_actions set source_data=source_data||'{\"casting_spell\":false}'",
   "update combat_instances set status='paused'",
   "update combat_actions set status='resolving'",
   "update combat_actions set campaign_id=gen_random_uuid()"
  ]){
   await db.exec('begin;'+sql+';update combatants set current_kp=9;');
   await check(9,6,sql.includes('resolving')?'resolving':'planned',0);
   await db.exec('rollback;');
  }
  await db.exec("begin;update combatants set status='dead',current_kp=0;");
  await check(0,6,'resolved',1);
  await db.exec(`rollback;begin;update combat_actions set source_data=source_data||'{"item_magic":{"psy_source":"artifact"}}';
   update combatants set current_kp=7;`);
  await check(7,6,'resolved',1);
  await db.exec('rollback;begin;update combatants set current_kp=8;update combatants set current_kp=7;');
  await check(7,5,'resolved',1);
  expect(await row('select player_visible,details from combat_log')).toMatchObject({player_visible:false,
   details:{cast_round:3,interrupted:true,effect_applied:false,psy_cost:1,success:false}});
  await db.exec(`rollback;update combat_actions set status='resolved',result='{"outcome":"fumble","psy_cost":3}';
    update combat_actions set result=result,status='resolved';`);
  await check(10,6,'resolved',1);
  expect(await row('select event_type,player_visible from combat_log')).toEqual({event_type:'spell_fumble',player_visible:false});
  expect((await row('select message from combat_log')).message).toContain('SL slår');
  await db.exec(`update combatants set visible_to_players=true;
    update combat_actions set status='resolving',result='{}',source_data='{"action_key":"antimagic_reaction"}';
    update combat_actions set status='resolved',result='{"outcome":"fumble","psy_cost":3,"mishap":{"sum":19,"message":"Snedtändning · T20 (16) + EG 3 = 19"}}';
    update combat_actions set result=result,status='resolved';`);
  await check(10,6,'resolved',2);
  expect(await row('select message,details from combat_log where player_visible')).toMatchObject({
    message:'Snedtändning · T20 (16) + EG 3 = 19',details:{psy_cost:3,mishap:{sum:19}}});
 }finally{await db.close()}
},30000);

it('installs only between fights and projects one loss to both combat and the character sheet',async()=>{
 const {prepareRounds}=await import('./fixtures/live-round-journey.mjs');
 const {turnDatabase,id}=await import('./fixtures/player-server.mjs');
 const db=await turnDatabase();
 const migration=sql('20261214192547_live_spell_concentration_mishaps');
 try{
  await db.exec('begin');
  await prepareRounds({db,sql,id,fight:id(1),player:id(2),gm:id(3),hero:id(5),pet:id(6),enemy:id(7)});
  await db.exec('savepoint active_fight');
  await expect(db.exec(migration)).rejects.toThrow('Install between encounters only');
  await db.exec(`rollback to active_fight;
   update combat_instances set status='setup';
   alter table combat_actions add slot_key text,add created_at timestamptz default now();
   ${migration}
   update combat_instances set status='active';
   insert into combat_actions(id,combat_id,campaign_id,combatant_id,round_number,action_type,status,slot_key,source_data,player_visible)
    select gen_random_uuid(),combat_id,campaign_id,id,1,'spell','planned','primary',
     '{"action_key":"spell_cast","casting_spell":true,"effect_grade":1}',true from combatants where id='${id(5)}';
   set role authenticated;set fixture.uid='${id(3)}';
   update combatants set current_kp=7 where id='${id(5)}';
   update combatants set current_kp=6 where id='${id(5)}';
   reset role;`);
  const result=await db.query(`select current_kp,current_psy,data->'live' as sheet,
    (select count(*)::int from combat_log where event_type='spell_interrupted') as interruptions
    from combatants join characters on characters.id=combatants.source_id where combatants.id=$1`,[id(5)]);
  expect(result.rows[0]).toMatchObject({current_kp:6,current_psy:3,sheet:{KP:6,PSY:3},interruptions:1});
 }finally{await db.close()}
},30000);
