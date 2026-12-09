-- DEV only. Exercise the real map and combat functions without changing the arena.
begin;
set local lock_timeout='2s';
set local statement_timeout='30s';
select kandra.assert_dev(kandra.campaign());
do $test$
declare c uuid:=kandra.campaign(); gm uuid:=kandra.id('user-sl'); player uuid:=kandra.id('user-magiker');
 s uuid:=kandra.id('session-active'); m uuid;street uuid:=kandra.id('map-gata');loc uuid;loc2 uuid;src uuid;
 doc jsonb; out_ jsonb; pieces jsonb:='[]'; party jsonb; fight uuid; actors jsonb; init jsonb; hidden uuid; first_ uuid;
 scene uuid:=gen_random_uuid(); victim uuid; hero uuid; before_kp int; rev int; ns uuid:=gen_random_uuid();
begin
 select id into strict m from public.campaign_maps where campaign_id=c and name='Den spruckna lyktan';
 select id into strict loc from public.campaign_locations where campaign_id=c and location_key='vard';
 select id into strict loc2 from public.campaign_locations where campaign_id=c and location_key='mote';
 select id into strict src from public.campaign_monsters where campaign_id=c and name='Portvakten';
 perform set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true);
 perform set_config('request.jwt.claim.sub',gm::text,true);
 if exists(select from private.place_maps where map_id=m) then
  raise exception 'Run on a clean Kandra fixture before installing the optional example.';end if;
 -- Free the fixture's single encounter slot for this transaction only.
 update public.combat_instances set session_id=null where session_id=s and campaign_id=c;
 update public.campaign_location_state set status='explored' where campaign_id=c;
 update public.campaign_map_settings set active_map_id=street where campaign_id=c;
 select jsonb_agg(jsonb_build_array(id,q,r) order by id) into party from public.adventure_map_figures where session_id=s and map_id=street and character_id is not null;
 if jsonb_array_length(party)<>4 then raise exception 'Unexpected Kandra party';end if;
 -- A separate legacy scene may be imported twice without creating new IDs.
 insert into public.campaign_combat_scenes(id,campaign_id,map_id,location_id,name) values(scene,c,m,loc,'Prov');
 insert into public.campaign_combat_scene_combatants(scene_id,campaign_id,source_type,source_id,combatant_type,name,start_q,start_r,visible_to_players,state)
 values(scene,c,'monster',src,'monster','Dold',6,6,false,'{"footprint":{"shape":"triangle3","facing":1}}');
 set local role authenticated;
 doc:=public.place_map_editor(c,m,'import',jsonb_build_object('scene',scene));
 if doc is distinct from public.place_map_editor(c,m,'import',jsonb_build_object('scene',scene)) then raise exception 'Unstable import';end if;
 hidden:=(doc#>>'{figures,0,id}')::uuid;
 pieces:=doc->'figures';
 for n in 1..4 loop
  pieces:=pieces||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name','Vakt '||n,'kind','monster','source_id',src,'q',n,'r',6,
   'player_visible',true,'side','enemies','art','auto','participates',true,'footprint','{"shape":"single","facing":0}'::jsonb));
 end loop;
 doc:=doc||jsonb_build_object('links',jsonb_build_array(jsonb_build_object('location',loc,'cells','[[1,3],[2,3],[3,3],[4,3]]'::jsonb),
   jsonb_build_object('location',loc2,'cells','[[1,4]]'::jsonb)),'figures',pieces);
 out_:=public.place_map_editor(c,m,'save',jsonb_build_object('revision',0,'draft',
   jsonb_set(jsonb_set(doc,'{figures,1,q}','5'),'{figures,1,r}','7')));
 if jsonb_array_length(out_->'errors')=0 then raise exception 'Missed occupied satellite cell';end if;
 out_:=public.place_map_editor(c,m,'save',jsonb_build_object('revision',1,'draft',doc));
 if out_->'errors'<>'[]' then raise exception 'Draft errors %',out_->'errors';end if;
 begin
  perform public.place_map_editor(c,m,'save',jsonb_build_object('revision',1,'draft',doc));
  raise exception 'Stale save accepted';
 exception when serialization_failure then null;end;
 out_:=public.place_map_editor(c,m,'enable','{"revision":2}');
 rev:=(out_->>'revision')::int;
 begin
  update public.campaign_combat_scenes set name='Changed' where id=scene;
  raise exception 'Editable legacy scene';
 exception when raise_exception then if sqlerrm not like 'Kartan redigeras%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',player::text,true);
 begin
  perform public.place_map_editor(c,m,'read');
  raise exception 'Player can see draft';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',gm::text,true);
 begin
  perform public.place_map_editor(c,m,'enter',jsonb_build_object('session',s,'revision',rev,'location',loc2));
  raise exception 'Insufficient entry capacity accepted';
 exception when raise_exception then if sqlerrm not like 'För få lediga%' then raise;end if;end;
 if exists(select from public.adventure_map_figures where map_id=m and session_id=s) then raise exception 'Partial transfer';end if;
 perform public.place_map_editor(c,m,'enter',jsonb_build_object('session',s,'revision',rev,'location',loc));
 perform public.place_map_editor(c,m,'open',jsonb_build_object('session',s,'revision',rev));
 if (select count(*) from public.adventure_map_figures where map_id=m and session_id=s)<>9 then raise exception 'Missing or duplicate pieces';end if;
 begin
  update public.adventure_map_figures set q=5,r=7 where id=(pieces->1->>'id')::uuid;
  raise exception 'Occupied satellite accepted';
 exception when raise_exception then if sqlerrm not like '%blockerad%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',player::text,true);
 if exists(select from public.read_adventure_player_figures(m,s) where id=hidden)
   or exists(select from public.adventure_map_figures where id=hidden) then raise exception 'Hidden figure leaked';end if;
 perform set_config('request.jwt.claim.sub',gm::text,true);
 select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'figure_id',f.id,'source_id',coalesce(f.character_id,f.monster_id),
  'visible_to_players',f.player_visible,'q',f.q,'r',f.r,'sort_order',1,'current_kp',10,'max_kp',10,'current_psy',4,'max_psy',4,
  'movement_max',8,'flying',false,'state','{}'::jsonb)) into actors from public.adventure_map_figures f where session_id=s and map_id=m;
 select (t->>'id')::uuid into first_ from jsonb_array_elements(actors) t where t->>'visible_to_players'='true' limit 1;
 init:=jsonb_build_object('order',jsonb_build_array(first_),'results','[]'::jsonb);
 fight:=public.play_place_encounter(m,s,rev,actors,init);
 if not exists(select from public.combatants where combat_id=fight and source_instance_key=hidden::text and state#>>'{footprint,shape}'='triangle3' and not visible_to_players)
   then raise exception 'Lost hidden footprint';end if;
 update public.combat_instances set settings=settings||'{"turn_undo_current":{"secret":"dold"}}' where id=fight;
 if public.read_place_undo(fight)#>>'{turn_undo_current,secret}' is distinct from 'dold' then raise exception 'GM lost undo';end if;
 perform set_config('request.jwt.claim.sub',player::text,true);
 if public.read_place_undo(fight) is not null or exists(select from public.combat_instances where id=fight and settings?'turn_undo_current') then raise exception 'Undo leaked';end if;
 if exists(select from public.combatants where combat_id=fight and source_instance_key=hidden::text) then raise exception 'Hidden participant leaked';end if;
 begin perform public.play_place_encounter(m,s,rev,actors,init);raise exception 'Player started encounter';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',gm::text,true);
 select id,current_kp into strict hero,before_kp from public.combatants where combat_id=fight and name_snapshot='Mira Glöd';
 update public.combatants set current_kp=current_kp-1 where id=hero;
 if not exists(select from public.characters ch join public.combatants a on a.source_id=ch.id where a.id=hero and (ch.data#>>'{live,KP}')::int=before_kp-1) then raise exception 'Shared KP lost';end if;
 update public.combatants set visible_to_players=true,current_kp=7 where combat_id=fight and source_instance_key=hidden::text;
 select id into strict victim from public.combatants where combat_id=fight and name_snapshot='Vakt 1';
 update public.combatants set status='dead',current_kp=0 where id=victim;
 perform public.combat_finish_and_recover_with_reason(fight,false,85,'interrupted');
 perform public.place_map_editor(c,m,'return',jsonb_build_object('session',s,'revision',rev));
 if party is distinct from (select jsonb_agg(jsonb_build_array(id,q,r) order by id) from public.adventure_map_figures where session_id=s and map_id=street and character_id is not null)
   then raise exception 'Return changed identity or position';end if;
 perform public.place_map_editor(c,m,'enter',jsonb_build_object('session',s,'revision',rev,'location',loc));
 if (select count(*) from public.adventure_map_figures where map_id=m and session_id=s)<>8 or not exists(select from public.adventure_map_figures where id=hidden and player_visible)
   then raise exception 'Revisit lost outcome';end if;
 reset role;
 update public.game_sessions set status='closed',ended_at=now() where id=s;
 insert into public.game_sessions(id,campaign_id,status) values(ns,c,'active');
 perform public.place_map_editor(c,m,'open',jsonb_build_object('session',ns,'revision',rev));
 if (select count(*) from public.adventure_map_figures where map_id=m and session_id=ns)<>8 then raise exception 'Next meeting lost board';end if;
 if not exists(select from public.combatants where combat_id=fight and id=victim and status='dead') then raise exception 'Archive changed';end if;
end $test$;
select 'passed' as place_maps;
rollback;
