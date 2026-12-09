-- Only the disposable runner executes this fixture. Use the existing definition and manual Astrid silver.
create function pg_temp.ident(n integer) returns uuid language sql immutable as $$
  select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into honor_grants(character_id,honor_id,granted_by,reason,award_tier)
 values(pg_temp.ident(30),pg_temp.ident(70),auth.uid(),'Astrids äldre manuella silver','silver');
update honor_definitions set grant_mode='automatic' where id=pg_temp.ident(70);

create function pg_temp.hit(gross integer) returns jsonb language sql immutable as $$
 select jsonb_build_object('outcome','success','success',true,'hit_resolved',true,'awaiting_parry',false,
   'damage',jsonb_build_object('gross_damage',gross,'damage_bonus_value',5,'weapon_damage_value',gross-5,
   'armor_absorption',gross,'net_damage',0))
$$;
create function pg_temp.check_true(ok boolean,label text) returns void language plpgsql as $$
 begin if ok is distinct from true then raise exception 'FAIL %',label; end if; end $$;
update combat_actions set result=pg_temp.hit(case when id=pg_temp.ident(80) then 20 else 95 end)
 where combat_id=pg_temp.ident(40) and status='resolved';
-- Runner preseed includes a hidden actor, private action, and a corrected action with its own grant.
select pg_temp.check_true(not exists(select from private.devastating_blow_rules),'off on install');

begin;
select public.combat_finish_and_recover_with_reason(pg_temp.ident(40),false,85,'interrupted');
set constraints all immediate;
select pg_temp.check_true(not exists(select from honor_grants where devastating_blow_combat_id is not null),'off at finish');
select pg_temp.check_true((select w.tier from private.group_endings e cross join lateral private.devastating_blow_winners(e) w
 where e.combat_id=pg_temp.ident(40))='gold','read-only historical simulation');
rollback;

insert into private.devastating_blow_rules values(pg_temp.ident(10),pg_temp.ident(70));
-- Each matrix entry closes an independent copy of the real battle, then rolls back to the fixture.
create procedure pg_temp.check_case(gross integer,expected text,patch jsonb default '{}',state text default 'resolved')
language plpgsql as $$
declare actual text; fighter uuid; source text;
begin
 update combat_actions set result=pg_temp.hit(gross)||patch,status=state where id=pg_temp.ident(80);
 perform public.combat_finish_and_recover_with_reason(pg_temp.ident(40),false,85,'interrupted');
 set constraints all immediate;
 select g.award_tier,g.character_id,g.source_event_id into actual,fighter,source from honor_grants g
  where g.devastating_blow_combat_id=pg_temp.ident(40);
 perform pg_temp.check_true(actual is not distinct from expected, format('gross=%s %s %s -> %s, got %s',gross,patch,state,expected,actual));
 if actual is not null then
  perform pg_temp.check_true(fighter=pg_temp.ident(30) and exists(select from chronicle_effective_events e
    where e.source_action_id=pg_temp.ident(80) and source='chronicle.event:'||e.id),'winning fact');
 end if;
end $$;
begin; call pg_temp.check_case(0,null); rollback;
begin; call pg_temp.check_case(9,null); rollback;
begin; call pg_temp.check_case(10,'bronze'); rollback;
begin; call pg_temp.check_case(14,'bronze'); rollback;
begin; call pg_temp.check_case(15,'silver'); rollback;
begin; call pg_temp.check_case(19,'silver'); rollback;
begin; call pg_temp.check_case(20,'gold'); rollback;
begin; call pg_temp.check_case(500,'gold','{"outcome":"perfect"}'); rollback;
begin; call pg_temp.check_case(99,null,'{"outcome":"fumble"}'); rollback;
begin; call pg_temp.check_case(99,null,'{"outcome":"fail"}'); rollback;
begin; call pg_temp.check_case(99,null,'{"success":false}'); rollback;
begin; call pg_temp.check_case(99,null,'{"hit_resolved":false}'); rollback;
begin; call pg_temp.check_case(99,null,'{"awaiting_parry":true}'); rollback;
begin; call pg_temp.check_case(99,null,'{"parry_decision":"parried"}'); rollback;
begin; call pg_temp.check_case(99,null,'{}','planned'); rollback;
begin; call pg_temp.check_case(99,null,'{}','cancelled'); rollback;
begin; call pg_temp.check_case(99,null,'{"damage":{"gross_damage":"20","net_damage":0}}'); rollback;
begin; update honor_definitions set grant_mode='manual' where id=pg_temp.ident(70); call pg_temp.check_case(20,null); rollback;
begin; update honor_definitions set status='draft' where id=pg_temp.ident(70); call pg_temp.check_case(20,null); rollback;
begin; update honor_definitions set campaign_id=pg_temp.ident(11) where id=pg_temp.ident(70); call pg_temp.check_case(20,null); rollback;

-- Real browser battle keeps a second valid silver hit. Cancelling gold later must downgrade only this one grant.
insert into combat_actions(id,combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result,player_visible)
 select pg_temp.ident(84),combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,pg_temp.hit(16),true
 from combat_actions where id=pg_temp.ident(80);

-- Positive awards in successive battles and meetings; an equally strong fact in campaign B stays local.
create procedure pg_temp.battle(f uuid,c uuid,s uuid,ch uuid,gross integer)
language plpgsql as $$
declare actor uuid:=gen_random_uuid(); target uuid:=gen_random_uuid();
begin
 insert into combat_instances(id,campaign_id,session_id,name,status) values(f,c,s,'Disposable battle','active');
 insert into combatants(id,combat_id,campaign_id,source_type,source_id,name_snapshot,side,visible_to_players)
 values(actor,f,c,'character',ch,'Fighter','heroes',true),(target,f,c,'monster',gen_random_uuid(),'Visible target','enemies',true);
 insert into combat_actions(combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result,player_visible)
 values(f,c,actor,target,1,'normal','attack','resolved',pg_temp.hit(gross),true);
 perform public.combat_finish_and_recover_with_reason(f,false,85,'enemies_defeated');
end $$;
begin;
select public.combat_finish_and_recover_with_reason(pg_temp.ident(40),false,85,'interrupted');
call pg_temp.battle(pg_temp.ident(201),pg_temp.ident(10),pg_temp.ident(20),pg_temp.ident(30),15);
set constraints all immediate;
select pg_temp.check_true((select count(*)=2 and count(distinct award_tier)=2 from honor_grants
 where devastating_blow_combat_id in (pg_temp.ident(40),pg_temp.ident(201))),'independent battles');
set constraints all deferred;
select public.close_group_meeting(pg_temp.ident(10),pg_temp.ident(20),'First');
insert into game_sessions(id,campaign_id,title) values(pg_temp.ident(21),pg_temp.ident(10),'Second');
insert into game_session_participants(session_id,campaign_id,character_id,character_name_snapshot)
 values(pg_temp.ident(21),pg_temp.ident(10),pg_temp.ident(30),'Astrid');
call pg_temp.battle(pg_temp.ident(202),pg_temp.ident(10),pg_temp.ident(21),pg_temp.ident(30),20);
select public.close_group_meeting(pg_temp.ident(10),pg_temp.ident(21),'Second');
set constraints all immediate;
select pg_temp.check_true((select jsonb_array_length(r->'awards')=1 and r#>>'{awards,0,tier}'='gold' from
 public.read_group_endings(pg_temp.ident(10),null,5,array[pg_temp.ident(21)]) r),'new meeting includes only its own grant');

set constraints all deferred;
insert into game_sessions(id,campaign_id,title) values(pg_temp.ident(22),pg_temp.ident(11),'Other campaign');
insert into characters(id,campaign_id,owner_id,name) values(pg_temp.ident(32),pg_temp.ident(11),pg_temp.ident(2),'Fighter B');
insert into campaign_members(campaign_id,user_id,role) values(pg_temp.ident(11),pg_temp.ident(2),'player');
insert into game_session_participants(session_id,campaign_id,character_id,character_name_snapshot)
 values(pg_temp.ident(22),pg_temp.ident(11),pg_temp.ident(32),'Fighter B');
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000004';
call pg_temp.battle(pg_temp.ident(203),pg_temp.ident(11),pg_temp.ident(22),pg_temp.ident(32),80);
set constraints all immediate;
select pg_temp.check_true(not exists(select from honor_grants where devastating_blow_combat_id=pg_temp.ident(203)),'unbound B');
select pg_temp.check_true((select count(*)=0 from public.read_group_endings(pg_temp.ident(10))),'B cannot read A');
rollback;
begin;
insert into characters(id,campaign_id,owner_id,name) values(pg_temp.ident(33),pg_temp.ident(10),pg_temp.ident(2),'Second fighter');
insert into game_session_participants(session_id,campaign_id,character_id,character_name_snapshot)
 values(pg_temp.ident(20),pg_temp.ident(10),pg_temp.ident(33),'Second fighter');
insert into combatants(id,combat_id,campaign_id,source_type,source_id,name_snapshot,side,visible_to_players)
 values(pg_temp.ident(53),pg_temp.ident(40),pg_temp.ident(10),'character',pg_temp.ident(33),'Second fighter','heroes',true);
insert into combat_actions(combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result,player_visible)
 select combat_id,campaign_id,pg_temp.ident(53),target_combatant_id,round_number,phase,action_type,status,pg_temp.hit(10),true
 from combat_actions where id=pg_temp.ident(80);
select public.combat_finish_and_recover_with_reason(pg_temp.ident(40),false,85,'interrupted');
set constraints all immediate;
select pg_temp.check_true((select count(*)=2 and count(distinct character_id)=2 and count(distinct award_tier)=2
 from honor_grants where devastating_blow_combat_id=pg_temp.ident(40)),'per character and battle');
rollback;
select pg_temp.check_true(not has_table_privilege('authenticated','private.devastating_blow_rules','INSERT')
 and not has_function_privilege('authenticated','private.devastating_blow_winners(private.group_endings)','EXECUTE'),
 'campaign binding and simulation are not client-writable/callable');
begin;
set local role authenticated;
do $$
begin
  begin
    insert into public.honor_grants(honor_id,character_id,granted_by,award_tier,devastating_blow_combat_id)
    values('10000000-0000-4000-8000-000000000070','10000000-0000-4000-8000-000000000030',auth.uid(),'gold',
      '10000000-0000-4000-8000-000000000040');
    raise exception 'Client was able to tag a manual grant as automatic';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

-- A participating non-NPC played by the GM also qualifies.
begin;
update characters set owner_id=pg_temp.ident(1) where id=pg_temp.ident(30);
call pg_temp.check_case(20,'gold');
rollback;
