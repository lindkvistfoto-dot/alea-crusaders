-- Trigger an actual first star from a visible spell defeat. The parent and
-- child both carry damage, which must count only once.
begin;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into arcane_system_assets(id,asset_key,label,asset_path,app_sha256,app_bytes,width,height,alpha_preserved)
values(gen_random_uuid(),'arcane-test-relief','Test','hermes/system-asset/arcane-test-relief/'||repeat('a',64)||'.webp',repeat('a',64),1,1,1,true);
insert into honor_definitions(id,name,type,category,visibility,status,campaign_id,created_by,image_asset_id,grant_mode)
select '10000000-0000-4000-8000-000000000075','Skelettbane',type,'badge','public','active',campaign_id,created_by,'arcane-test-relief','automatic'
from honor_definitions where name='Förödande slag';
insert into chronicle_bane_bindings(campaign_id,rule_key,honor_id,enabled)
select campaign_id,'skelettbane',id,true from honor_definitions where name='Skelettbane';
update combatants set state=state||'{"race":"Skelett"}',current_kp=0,status='defeated' where name_snapshot='Visible skeleton';
insert into combat_actions(id,combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,result,player_visible)
select '10000000-0000-4000-8000-000000000090',combat_id,campaign_id,combatant_id,target_combatant_id,2,'normal','spell','resolved',
 jsonb_build_object('outcome','success','spell_name','Eld','damage',hit,'target_results',jsonb_build_array(jsonb_build_object('target_id',target_combatant_id,'damage',hit))),true
from combat_actions cross join lateral (select '{"kp_before":10,"kp_after":0,"net_damage":16,"defeated":true}'::jsonb hit) x
where id='10000000-0000-4000-8000-000000000080';
commit;
