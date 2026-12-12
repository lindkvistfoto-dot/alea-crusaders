-- Operator-only rehearsal. Every simulated action uses permanent fixture rows.
begin isolation level serializable;
set local lock_timeout='3s';
set local statement_timeout='35s';
select kandra.assert_dev(kandra.campaign());
\ir reset-preflight.sql
set local kandra_test.rehearsal='rollback';
do $historical_tier$
begin
 if exists(select from pg_catalog.pg_attribute where attrelid=pg_catalog.to_regclass('public.honor_grants')
    and attname='award_tier' and attnum>0 and not attisdropped and not attnotnull) then
  if kandra.baseline_semantic('public.honor_grants','[{"id":"fixture"}]')
     is distinct from kandra.semantic('[{"id":"fixture","award_tier":null}]')
   or kandra.baseline_semantic('public.honor_grants','[{"id":"fixture","award_tier":"gold"}]')
     is distinct from kandra.semantic('[{"id":"fixture","award_tier":"gold"}]')
   or kandra.baseline_semantic('public.characters','[{"id":"fixture"}]')
     is distinct from kandra.semantic('[{"id":"fixture"}]') then
    raise exception 'Historical award tier normalization failed';
  end if;
 end if;
end $historical_tier$;
do $ids$
declare c uuid:=kandra.campaign(); u uuid; k text;
begin
 select created_by into strict u from public.campaigns where id=c;
 perform set_config('kandra_test.owner',u::text,true);
 perform set_config('kandra_test.campaign',c::text,true);
 foreach k in array array['char-krigare','char-magiker','user-sl','user-magiker','map-gata','session-active','link-brev','link-bud'] loop
  perform set_config('kandra_test.'||replace(k,'-','_'),kandra.id(k)::text,true);
 end loop;
end $ids$;
set local role authenticated;
do $roles$
declare c uuid:=current_setting('kandra_test.campaign')::uuid; owner_id uuid:=current_setting('kandra_test.owner')::uuid;
 count_rows int; other uuid:=gen_random_uuid();
begin
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if private.is_admin() then raise exception 'Owner must exercise regular campaign privileges'; end if;
 perform public.kandra_set_perspective(c,'gm');
 if not private.is_campaign_gm(c) or not exists(select from public.campaign_location_gm_notes where campaign_id=c) then
  raise exception 'Owner SL failed';end if;
 perform public.kandra_set_perspective(c,'player');
 if private.is_campaign_gm(c) or exists(select from public.campaign_location_gm_notes where campaign_id=c) then
  raise exception 'SL information in player perspective';end if;
 update public.characters set name=name where id=current_setting('kandra_test.char_krigare')::uuid;
 get diagnostics count_rows=row_count;
 if count_rows<>1 then raise exception 'Owner cannot control Signe';end if;
 update public.characters set name=name where id=current_setting('kandra_test.char_magiker')::uuid;
 get diagnostics count_rows=row_count;
 if count_rows<>0 then raise exception 'Player may edit another character';end if;
 begin perform public.kandra_set_perspective(other,'gm'); raise exception 'Wrong campaign accepted';
 exception when insufficient_privilege then null; end;
 perform public.kandra_set_perspective(c,'gm');
 perform set_config('request.jwt.claim.sub',current_setting('kandra_test.user_magiker'),true);
 begin perform public.kandra_set_perspective(c,'gm');raise exception 'Player could assume SL';
 exception when insufficient_privilege then null;end;
 -- Test accounts can also have explicit membership in other DEV arenas.
 if exists(select from public.campaigns x where not exists(
   select from public.campaign_members m where m.user_id=auth.uid() and m.campaign_id=x.id
 )) then raise exception 'Player sees a campaign without membership';end if;
 if public.read_arcane_gallery_image(c,'library',current_setting('kandra_test.link_brev')::uuid) is not null then raise exception 'Hidden gallery picture';end if;
 if public.read_arcane_gallery_image(c,'library',current_setting('kandra_test.link_bud')::uuid) is null then raise exception 'Shared gallery picture missing';end if;
 if has_schema_privilege(current_user,'kandra','usage') then raise exception 'Player could access reset';end if;
end $roles$;
reset role;
do $rehearsal$
declare c uuid:=kandra.campaign(); before_state text; msg bigint; encounter uuid; meeting_key uuid:=kandra.id('session-active');
begin
 -- The baseline is established inside this transaction only. This preserves manual progress on exit.
 perform kandra.reset(c,'all',kandra.fingerprint(c),'ÅTERSTÄLL KANDRA');
 before_state:=kandra.fingerprint(c);
 perform set_config('kandra_test.baseline',before_state,true);
 perform set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true);
 select id into strict encounter from public.combat_instances where campaign_id=c and map_id=kandra.id('map-krypta') and status='active';
 perform set_config('request.jwt.claim.sub',kandra.id('user-sl')::text,true);
 perform public.set_adventure_encounter_paused(encounter,true);
 if (select status from public.combat_instances where id=encounter)<>'paused' then raise exception 'Pause failed';end if;
 -- Resuming requires the encounter map to be current. Return to the street
 -- for the movement checks. Both switches stay inside the rehearsal.
 update public.campaign_map_settings set active_map_id=kandra.id('map-krypta') where campaign_id=c;
 perform public.set_adventure_encounter_paused(encounter,false);
 update public.campaign_map_settings set active_map_id=kandra.id('map-gata') where campaign_id=c;
 if (select count(*) from public.combatants a join public.adventure_map_figures f on f.id::text=a.source_instance_key
    where a.combat_id=encounter and f.session_id=meeting_key and (a.q,a.r)=(f.q,f.r))<>2 then raise exception 'Encounter positions changed';end if;
 update public.combatants set current_kp=1 where campaign_id=c and combat_id=encounter and id=kandra.id('crypt-actor-vakt');
 declare street uuid:=kandra.id('map-gata'); figure uuid:=kandra.id('figure-krigare'); epoch int;
 begin
  select (public.read_adventure_hex(street,meeting_key,true)->>'epoch')::int into strict epoch;
  perform public.command_adventure_hex(street,meeting_key,epoch,'setting','{"key":"grid","value":"always"}');
  if public.read_adventure_hex(street,meeting_key,true)->'prefs'->>'grid' is distinct from 'always' then raise exception 'Hex preference failed'; end if;
  select (public.read_adventure_hex(street,meeting_key,true)->>'epoch')::int into strict epoch;
  perform public.command_adventure_hex(street,meeting_key,epoch,'move',jsonb_build_object('id',figure,'from','[2,4]'::jsonb,'path','[[1,4]]'::jsonb));
  if not exists(select from public.adventure_map_figures where campaign_id=c and id=figure and (q,r)=(1,4)) then raise exception 'Hex move failed'; end if;
 end;
 if not exists(select from public.combat_instances where id=encounter and campaign_id=c and
     initiative->'order'->>0=kandra.id('crypt-actor-vakt')::text) then raise exception 'Initiative order changed'; end if;
 delete from public.messenger_messages where request_id=kandra.id('letter-after') and thread_id in (select id from public.messenger_threads where campaign_id=c);
 begin
  insert into public.honor_grants(honor_id,character_id,granted_by) values(kandra.id('honor-brons'),kandra.id('char-krigare'),kandra.id('user-sl'));
  raise exception 'Duplicate award accepted';
 exception when unique_violation then null;end;
 update public.characters set data=jsonb_set(data,'{live,KP}','2') where id=kandra.id('char-krigare') and campaign_id=c;
 update public.campaign_map_objects set rotation=175,scale_factor=1.6,player_visible=false
   where id=kandra.id('object-Träbord') and campaign_id=c;
 update public.campaign_map_academy set configuration=jsonb_set(configuration,'{darkness}','0.95') where map_id=kandra.id('map-gata') and campaign_id=c;
 update public.campaign_image_links set player_visible=true where id=kandra.id('link-brev') and campaign_id=c;
 update public.game_sessions set status='closed',ended_at=now() where id=kandra.id('session-active') and campaign_id=c;
 if exists(select from public.game_sessions where campaign_id=c and status='active') then raise exception 'Between-meeting state failed';end if;
 perform set_config('request.jwt.claim.sub',kandra.id('user-magiker')::text,true);
 msg:=public.messenger_send(c,kandra.id('user-anka'),'Återställningsprov',kandra.id('rehearsal-note'));
 if (select period from public.messenger_messages where seq=msg)<>'after' then raise exception 'Wrong inbox section';end if;
 if kandra.fingerprint(c)=before_state then raise exception 'Mutations were not observed';end if;
 begin perform kandra.reset(c,'all',before_state,'ÅTERSTÄLL KANDRA'); raise data_exception using message='Stale state accepted';
 exception when raise_exception then if sqlerrm not like 'Kandra changed%' then raise; end if;end;
 perform kandra.reset(c,'objects',kandra.fingerprint(c,'objects'),'ÅTERSTÄLL KANDRA');
 if (select data->'live'->>'KP' from public.characters where campaign_id=c and id=kandra.id('char-krigare'))<>'2' then raise exception 'Partial reset touched character';end if;
 perform kandra.reset(c,'all',kandra.fingerprint(c),'ÅTERSTÄLL KANDRA');
 perform kandra.reset(c,'all',kandra.fingerprint(c),'ÅTERSTÄLL KANDRA');
 if not exists (select from public.messenger_messages where seq=msg and request_id=kandra.id('rehearsal-note')) then
    raise exception 'A message outside the registered snapshot was removed'; end if;
 if kandra.fingerprint(c)<>before_state then raise exception 'Reset not deterministic';end if;
 begin perform kandra.reset(gen_random_uuid(),'all',before_state,'ÅTERSTÄLL KANDRA');raise exception 'Wrong campaign reset accepted';
 exception when insufficient_privilege then null;end;
end $rehearsal$;
select jsonb_build_object('suite','kandra-v3','baseline',current_setting('kandra_test.baseline'),'restored',kandra.fingerprint(kandra.campaign()),'status','pass','transaction','rollback','baselineTables',(select count(*) from kandra.baseline),
 'checks',jsonb_build_array('ordinary owner SL','owner as player','own and peer character','gallery projection','role isolation',
 'between meetings','combat pauses and resumes with positions','duplicate award denied','restored historical message and combat HP','hex settings and movement RPC','initiative order','unregistered message preserved','targeted reset','stale approval','full reset twice','wrong campaign')) as result;
rollback;
