-- Only disposable synthetic data, deliberately separate from the reference fight.
-- The deterministic v54 key produces an RFC 4122 UUID accepted by the legacy change subscription.
begin;
select kandra.assert_dev(kandra.campaign());
insert into public.campaigns(id,name,created_by) values(kandra.id('latency-campaign'),'Kandra · tillfälligt synkprov',kandra.id('user-sl'));
insert into public.campaign_members(campaign_id,user_id,role) select kandra.id('latency-campaign'),user_id,role from public.campaign_members where campaign_id=kandra.campaign() and user_id in (kandra.id('user-sl'),kandra.id('user-magiker'),kandra.id('user-tjuv'),kandra.id('user-anka')) on conflict do nothing;
insert into public.game_sessions(id,campaign_id,status,started_by,started_at) values(kandra.id('latency-session'),kandra.id('latency-campaign'),'active',kandra.id('user-sl'),now());
insert into public.campaign_maps(id,campaign_id,name,image_path,width,height,player_visible,fully_revealed)
values(kandra.id('latency-map-v1'),kandra.id('latency-campaign'),'Tillfälligt synkprov','kandra/latency-test.webp',1100,800,true,true);
insert into public.combat_instances(id,campaign_id,session_id,map_id,name,status,phase,settings)
values(kandra.id('latency-fight-v54'),kandra.id('latency-campaign'),kandra.id('latency-session'),kandra.id('latency-map-v1'),'Tillfälligt synkprov','active','movement','{"origin":"adventure","position_scope":"battle","rows":20}');
insert into public.combatants(id,combat_id,campaign_id,source_type,name_snapshot,side,q,r,visible_to_players,current_kp,max_kp)
select kandra.id('latency-'||n),kandra.id('latency-fight-v54'),kandra.id('latency-campaign'),'quick_enemy','Prov '||n,'enemies',n+2,4,n<>3,10,10 from generate_series(1,3) n;
update public.combatants set source_instance_key=id::text,movement_remaining=500,movement_max=500,
 q=case id when kandra.id('latency-1') then 4 when kandra.id('latency-2') then 8 else 12 end
 where combat_id=kandra.id('latency-fight-v54');
update public.combat_instances set active_actor_id=kandra.id('latency-1') where id=kandra.id('latency-fight-v54');
commit;
