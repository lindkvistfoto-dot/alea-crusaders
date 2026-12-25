-- Isolated, uncommitted routing test using the permanent DEV fixture.
begin;
select kandra.assert_dev(kandra.campaign());
select set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true),
  set_config('request.jwt.claim.sub',kandra.id('user-magiker')::text,true),
  set_config('alea.test_fight',(select id::text from public.combat_instances
    where campaign_id=kandra.campaign() and status='active' and settings->>'origin'='adventure' limit 1),true);
set local role authenticated;
do $$
declare f uuid:=current_setting('alea.test_fight')::uuid; s jsonb;
begin
 s:=public.encounter_sync(f,null,'{"user":"spoof","connected":true,"frames":[{"key":"r1","at":1}],
 "rehearsal":{"tab":"11111111-1111-4111-8111-111111111111","seq":1,"seconds":10,"frames":600,"hidden":false,
   "fps":59.9,"requests":-10,"attacks":"not allowed","rolls":{"unexpected":7},"secret":"spoof","gm":true}}');
 if s->'accepted' is distinct from 'true'::jsonb then raise exception 'Missing receipt';end if;
 perform private.encounter_receipt(f,'{"frames":[{"key":"r2","at":2}]}');
 perform private.encounter_receipt(f,'{"frames":[],"rehearsal":{"tab":"bad","hidden":true}}');
 if public.encounter_sync(f,null,'{"frames":"invalid"}')->'accepted' is distinct from 'false'::jsonb then
   raise exception 'Invalid frames accepted';end if;
end $$;
reset role;
do $$
declare f uuid:=current_setting('alea.test_fight')::uuid; u uuid:=kandra.id('user-magiker'); n int; good int; total int;
begin
 select count(*) into n from public.campaign_members where campaign_id=kandra.campaign() and role='gm';
 select count(*),count(*) filter(where private and payload->>'user'=u::text and
   topic in (select 'alea-cues:'||f||':'||user_id from public.campaign_members where campaign_id=kandra.campaign() and role='gm') and
   (payload->'rehearsal'='{"tab":"11111111-1111-4111-8111-111111111111","seq":1,"seconds":10,"frames":600,"hidden":false,"fps":59.9}'::jsonb
    and payload->'frames'='[{"key":"r1","at":1}]'::jsonb
   or not(payload?'rehearsal') and payload->'frames' in ('[]'::jsonb,'[{"key":"r2","at":2}]'::jsonb)))
 into total,good from realtime.messages where event='receipt' and inserted_at>=transaction_timestamp()
   and topic like 'alea-cues:'||f||':%';
 if n<1 or total<>3*n or total<>good then raise exception 'Invalid GM report routing %, %, %',n,total,good;end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin
   perform private.encounter_receipt(f,'{"frames":[]}');
   raise exception 'Nonmember accepted';
 exception when insufficient_privilege then null;
 end;
end $$;
select '116 verified' as result;
rollback;
