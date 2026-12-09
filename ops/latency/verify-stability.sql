begin;
select kandra.assert_dev(kandra.campaign());
select set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true),
 set_config('request.jwt.claim.sub',kandra.id('user-magiker')::text,true);
set local role authenticated;
do $$
declare f uuid:='c6204268-7835-4775-b539-1037a198482d'; b jsonb; s jsonb;
begin
 select public.encounter_board(f,campaign_id,session_id,map_id,
   array(select source_instance_key from public.combatants where combat_id=f)||array['not-discovered'],'{}')
 into b from public.combat_instances where id=f;
 if jsonb_array_length(b->'actors') is distinct from 2 or b::text like '%Prov 3%' then
   raise exception 'Unexpected actor projection';end if;
 s:=public.encounter_sync(f,null,'{"user":"spoof","connected":true,"frames":[{"key":"r1","at":1,"private":"no"}]}');
 if s->'accepted' is distinct from 'true'::jsonb then raise exception 'Receipt rejected';end if;
 if public.encounter_sync(f,null,'{"frames":"invalid"}')->'accepted' is distinct from 'false'::jsonb then
   raise exception 'Invalid frame accepted';end if;
end $$;
reset role;
do $$
declare f uuid:=kandra.id('latency-fight-v54'); u uuid:=kandra.id('user-magiker');
begin
 if not exists(select from realtime.messages where event='receipt' and inserted_at>=transaction_timestamp()
   and topic='alea-cues:'||f||':'||kandra.id('user-sl') and payload->>'user'=u::text and payload::text not like '%private%')
 or exists(select from realtime.messages where event='receipt' and inserted_at>=transaction_timestamp()
   and topic like 'alea-cues:'||f||':%' and topic<>'alea-cues:'||f||':'||kandra.id('user-sl'))
 then raise exception 'Unexpected receipt routing';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if public.encounter_sync(f,null,'{"frames":[]}') is not null then raise exception 'Nonmember access';end if;
end $$;
rollback;
