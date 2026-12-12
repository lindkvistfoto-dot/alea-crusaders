-- DEV only. Check the installed sync-board.sql on the idle latency fixture.
begin;
set local statement_timeout='15s';
set local lock_timeout='500ms';
select kandra.assert_dev(kandra.campaign());
do $$
declare campaign uuid:=kandra.id('latency-campaign'); fight uuid:=kandra.id('latency-fight-v54');
  actor uuid:=kandra.id('latency-1'); gm uuid:=kandra.id('user-sl');
begin
 if not exists(
   select from public.combat_instances i join public.campaigns c on c.id=i.campaign_id
   where i.id=fight and c.id=campaign and c.created_by=gm and c.name='Kandra · tillfälligt synkprov'
     and i.status='active' and i.phase='movement' and i.active_actor_id=actor
     and i.map_id=kandra.id('latency-map-v1') and i.session_id=kandra.id('latency-session')
     and i.settings->>'position_scope'='battle'
 ) or (select count(*)=4 and bool_and(user_id in (gm,kandra.id('user-magiker'),
         kandra.id('user-tjuv'),kandra.id('user-anka'))) from public.campaign_members
         where campaign_id=campaign) is not true then raise exception 'Wrong fixture'; end if;
 perform set_config('probe.campaign',campaign::text,true);
 perform set_config('probe.game',kandra.id('latency-session')::text,true);
 perform set_config('probe.map',kandra.id('latency-map-v1')::text,true);
 perform set_config('probe.actor',actor::text,true);
 perform set_config('probe.fight',fight::text,true);
 perform set_config('probe.player',kandra.id('user-anka')::text,true);
 perform set_config('request.jwt.claim.sub',gm::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gm,'role','authenticated')::text,true);
end $$;

select set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true);
set local role authenticated;
do $$
declare
 f uuid:=current_setting('probe.fight'); actor uuid:=current_setting('probe.actor');
 c uuid:=current_setting('probe.campaign'); g uuid:=current_setting('probe.game'); m uuid:=current_setting('probe.map');
 viewer text:=current_setting('probe.player'); a public.combatants;
 keys text[]; rev bigint; batch jsonb; board jsonb;
begin
 select * into strict a from public.combatants where id=actor and combat_id=f and q in (4,5) and r=4;
 select array_agg(source_instance_key) into keys from public.combatants where combat_id=f;
 select revision into strict rev from public.adventure_live_signals where encounter_id=f;
 perform public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining,
   jsonb_build_array(jsonb_build_object('q',9-a.q,'r',a.r)));
 perform set_config('request.jwt.claim.sub',viewer,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated')::text,true);
 batch:=public.kandra_sync_board(f,rev,null,c,g,m,keys,'{}');
 board:=public.encounter_board(f,c,g,m,keys,'{}');
 if board is null or batch->'snapshot' is distinct from board or batch->'turns' is null
    or jsonb_array_length(board->'actors') is distinct from 2 or batch::text like '%Prov 3%'
    or (batch->>'revision')::bigint is distinct from rev+1 then
    raise exception 'Unexpected projection'; end if;
 if public.kandra_sync_board(f,rev+1,null,c,g,m,keys,'{}') ? 'snapshot'
   or public.kandra_sync_board(f,rev-1,null,c,g,m,keys,'{}') ? 'snapshot'
   or public.kandra_sync_board(f,rev,null,c,g,m,array_fill('x'::text,array[65]),'{}') ? 'snapshot'
   or public.kandra_sync_board(f,rev,null,c,g,gen_random_uuid(),keys,'{}') is not null then
   raise exception 'Unexpected board reuse'; end if;
 viewer=gen_random_uuid()::text;
 perform set_config('request.jwt.claim.sub',viewer,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated')::text,true);
 if public.kandra_sync_board(f,rev,null,c,g,m,keys,'{}') is not null then
   raise exception 'Nonmember received data'; end if;
end $$;
reset role;
select 'ok' as projection_test;
rollback;
