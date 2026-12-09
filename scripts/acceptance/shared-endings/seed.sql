-- Disposable IDs only. All expected game state is created after the migrations.
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','gm@example.invalid'),
 ('10000000-0000-4000-8000-000000000002','reader@example.invalid'),
 ('10000000-0000-4000-8000-000000000003','absent@example.invalid'),
 ('10000000-0000-4000-8000-000000000004','other@example.invalid');
insert into campaigns(id,name) values ('10000000-0000-4000-8000-000000000010','Disposable'),('10000000-0000-4000-8000-000000000011','Second');
insert into campaign_members(campaign_id,user_id,role)
select ('10000000-0000-4000-8000-'||lpad(c::text,12,'0'))::uuid,
 ('10000000-0000-4000-8000-'||lpad(u::text,12,'0'))::uuid,r
from (values (10,1,'gm'),(10,2,'player'),(10,3,'player'),(11,4,'gm')) as m(c,u,r);
insert into game_sessions(id,campaign_id,title) values
 ('10000000-0000-4000-8000-000000000020','10000000-0000-4000-8000-000000000010','Provkväll');
insert into characters(id,campaign_id,owner_id,name)
select ('10000000-0000-4000-8000-'||lpad(ch::text,12,'0'))::uuid,'10000000-0000-4000-8000-000000000010',
 ('10000000-0000-4000-8000-'||lpad(u::text,12,'0'))::uuid,n from (values(30,2,'Astrid'),(31,3,'Frånvarande')) p(ch,u,n);
insert into game_session_participants(session_id,campaign_id,character_id,character_name_snapshot,left_at)
 select '10000000-0000-4000-8000-000000000020',campaign_id,id,name,case when name='Frånvarande' then now() end from characters;
insert into combat_instances(id,campaign_id,session_id,name,status,round_number,phase,settings)
 values ('10000000-0000-4000-8000-000000000040','10000000-0000-4000-8000-000000000010',
 '10000000-0000-4000-8000-000000000020','Private GM name','active',2,'movement','{"end_summary":{"enemy_kp":989,"notes":"SECRET"}}');
insert into combatants(id,combat_id,campaign_id,source_type,source_id,name_snapshot,side,visible_to_players,current_kp,max_kp)
 select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'10000000-0000-4000-8000-000000000040',
 '10000000-0000-4000-8000-000000000010',kind,('10000000-0000-4000-8000-'||lpad(ch::text,12,'0'))::uuid,name,side,v,10,10
 from (values (50,'character',30,'Astrid','heroes',true),(51,'monster',61,'Visible skeleton','enemies',true),(52,'monster',62,'SECRET monster','enemies',false)) actors(n,kind,ch,name,side,v);
insert into honor_definitions(id,name,type,category,visibility,status,campaign_id,created_by)
 select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,name,'achievement','award',v,st,'10000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000001'
 from (values (70,'Förödande slag','public','active'),(71,'Kvällens insats','public','active'),(72,'SECRET draft','public','active'),(73,'Äldre manuell','public','active'),(74,'Ångrad träff','public','active')) x(n,name,v,st);
insert into combat_actions(id,combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result,player_visible)
 select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'10000000-0000-4000-8000-000000000040',
 '10000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000050',
 ('10000000-0000-4000-8000-'||lpad(target::text,12,'0'))::uuid,1,'normal','attack','resolved',
 '{"outcome":"hit","hit_resolved":true,"gm_note":"SECRET","total_damage":21}',public_event
 from (values (80,51,true),(81,52,true),(82,51,true),(83,51,false)) x(n,target,public_event);
update combat_actions set status='cancelled' where id='10000000-0000-4000-8000-000000000082';
set role authenticated;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into honor_grants(character_id,honor_id,granted_by,reason,award_tier,ending_session_id,ending_combat_id)
 select '10000000-0000-4000-8000-000000000030',('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,auth.uid(),'SECRET award note',t,
 '10000000-0000-4000-8000-000000000020',case when n<>71 then '10000000-0000-4000-8000-000000000040'::uuid end
 from (values (70,'gold'),(71,'silver'),(72,'bronze')) awards(n,t)
 where n<>70 or current_setting('fixture.devastating_blow',true) is distinct from 'on';

-- Neither the time of a manual award nor the existence of a corrected fact assigns it to this meeting.
insert into honor_grants(character_id,honor_id,granted_by,reason,award_tier)
 values ('10000000-0000-4000-8000-000000000030','10000000-0000-4000-8000-000000000073',auth.uid(),'Legacy award','gold');
reset role;
insert into honor_grants(character_id,honor_id,granted_by,reason,award_tier,source_event_id)
 select '10000000-0000-4000-8000-000000000030','10000000-0000-4000-8000-000000000074',
 '10000000-0000-4000-8000-000000000001','Fixture corrected award','bronze','chronicle.event:'||id
 from chronicle_events where source_action_id='10000000-0000-4000-8000-000000000082' and event_type='combat.attack_resolved';
update honor_definitions set status='draft' where name='SECRET draft';
