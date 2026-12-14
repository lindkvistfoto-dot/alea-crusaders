import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {turnDatabase,id} from './fixtures/player-server.mjs';

const sql=name=>readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');

it('reconciles restored KP before opening initiative and retains the LIVE SMI and GM checks',async()=>{
 const db=await turnDatabase();
 const campaign=id(1),fight=id(40),enemy=id(41),hero=id(42),figure=id(43);
 const play=smi=>db.query('select play_prepared_adventure_encounter($1,$1,$1,1,null,\'[]\',$2)',[campaign,JSON.stringify(smi)]);
 try{
  // Use the real opening roll. Only the map preparation step is simulated.
  const roll=sql('20261207063000_stage_prepared_adventure_initiative');
  await db.exec(`
   set fixture.uid='${id(3)}';
   create publication supabase_realtime;
   create function private.adventure_board_changed() returns trigger language plpgsql as 'begin return null; end';
   alter table characters add data jsonb default '{"live":{"KP":7,"KPmax":10,"PSY":3,"PSYmax":5}}';
   alter table combat_instances add initiative jsonb default '{"status":"pending"}';
   update combat_instances set status='completed';
   drop function roll_prepared_adventure_opening_initiative(uuid,jsonb);
   ${roll.slice(roll.indexOf('create function public.roll_prepared_adventure_opening_initiative'),roll.indexOf('revoke all',roll.indexOf('create function public.roll_prepared_adventure_opening_initiative')))}
   create or replace function open_prepared_adventure_encounter(uuid,uuid,uuid,int,uuid,jsonb)
   returns uuid language plpgsql as $$
   begin
    insert into public.combat_instances(id,campaign_id,map_id,session_id,status,settings,round_number,phase)
    values ('${fight}',$1,$3,$2,'active','{"position_scope":"battle","origin":"adventure","opening_initiative":true}',1,'initiative');
    insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,state,status,visible_to_players,q,r)
    values ('${enemy}','${fight}',$1,'monster','${id(9)}','${figure}','{}','active',true,1,1),
           ('${hero}','${fight}',$1,'character','${id(5)}','${id(5)}','{}','active',true,2,1);
    return '${fight}';
   end $$;
  `);
  await db.query(sql('20261214115747_live_shared_vitals_initiative'));
  await db.exec(`
   insert into public.combat_instances(id,campaign_id,status,settings) values ('${id(44)}','${campaign}','active','{"origin":"adventure"}');
   insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,state,status,current_kp)
   values ('${id(45)}','${id(44)}','${campaign}','monster','${id(9)}','${figure}','{}','dead',0);
   update combat_instances set status='completed' where id='${id(44)}';
  `);
  const roster={[enemy]:11,[hero]:14};
  await db.exec(`set fixture.uid='${id(2)}'`);
  await expect(play(roster)).rejects.toThrow(/Endast SL/);
  await db.exec(`set fixture.uid='${id(3)}'`);
  await expect(play({...roster,[id(99)]:9})).rejects.toThrow(/Deltagarna/);
  await expect(play({[enemy]:11})).rejects.toThrow(/Deltagarna/);
  await expect(play({...roster,[hero]:-1})).rejects.toThrow(/Ogiltigt initiativ/);
  await play(roster);
  const state=(await db.query('select initiative,active_actor_id from combat_instances where id=$1',[fight])).rows[0];
  // A summon from the previous fight must still participate with its caster.
  const summoned=await db.query("select id from combatants where combat_id=$1 and state?'summon_bond'",[fight]);
  expect(summoned.rows).toHaveLength(1);
  expect(state.initiative.status).toBe('resolved');
  expect(state.initiative.order.slice().sort()).toEqual([hero,summoned.rows[0].id].sort());
  expect(state.active_actor_id).toBe(state.initiative.order[0]);
  expect((await db.query('select status,current_kp from combatants where id=$1',[enemy])).rows[0]).toEqual({status:'dead',current_kp:0});
  expect((await db.query('select current_kp,current_psy from combatants where id=$1',[hero])).rows[0]).toEqual({current_kp:7,current_psy:3});
 }finally{await db.close();}
},30000);
