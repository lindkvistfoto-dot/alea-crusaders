-- Optional, additive DEV operator step. The two existing functions run as
-- the requesting player. No extra privileges, broadcast or persistent cache.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
 if kandra.campaign() is distinct from '573a14eb-6ffe-4060-967f-f55354ce0495'::uuid
   or kandra.id('latency-campaign') is distinct from 'bb40ffad-3691-5335-a47e-0d35f0cda7d8'::uuid
   or to_regprocedure('public.encounter_sync(uuid,bigint,jsonb)') is null
   or to_regprocedure('public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb)') is null
   or exists(select from pg_proc where pronamespace='public'::regnamespace and proname='kandra_sync_board') then
   raise exception 'Wrong environment, prerequisites or existing trial';
 end if;
end $guard$;

create function public.kandra_sync_board(f uuid, after_revision bigint, report jsonb,
 campaign uuid, game uuid, board_map uuid, figures text[], known jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $sync$
declare batch jsonb; board jsonb;
begin
 if (campaign in ('573a14eb-6ffe-4060-967f-f55354ce0495','bb40ffad-3691-5335-a47e-0d35f0cda7d8')
     and auth.uid() is not null and exists(
       select from public.combat_instances i where i.id=f and i.campaign_id=campaign
         and i.session_id=game and i.map_id=board_map
     )) is not true then return null; end if;
 batch:=public.encounter_sync(f,after_revision,report);
 -- Only one contiguous move that the caller has already animated.
 -- Missed events and any other change use normal ordered recovery.
 if (after_revision>=0 and (batch->>'revision')::bigint=after_revision+1
     and jsonb_array_length(batch->'events')=1 and batch#>>'{events,0,kind}'='move'
     and cardinality(figures) between 1 and 64 and octet_length(figures::text)<=8192
     and jsonb_typeof(known)='object' and octet_length(known::text)<=8192) is not true
   then return batch; end if;
 -- Use a single snapshot for the projection and revision checks. If another
 -- action arrived after the sync, leave the regular board read in place.
 select public.encounter_board(f,campaign,game,board_map,figures,known) into board
 from public.adventure_live_signals s where s.encounter_id=f
   and s.revision=(batch->>'revision')::bigint and s.state_revision=(batch->>'state')::bigint;
 if board#>>'{fight,id}'=f::text then
   return batch||jsonb_build_object('snapshot',board);
 end if;
 return batch;
end $sync$;
revoke all on function public.kandra_sync_board(uuid,bigint,jsonb,uuid,uuid,uuid,text[],jsonb)
 from public,anon,authenticated;
grant execute on function public.kandra_sync_board(uuid,bigint,jsonb,uuid,uuid,uuid,text[],jsonb)
 to authenticated;
notify pgrst,'reload schema';
