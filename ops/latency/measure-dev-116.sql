-- Optional DEV integration sample. Exercise 20 sets of three ordinary sync
-- calls in a single rolled-back transaction. No game state is advanced.
begin;
set local statement_timeout='5s';
select kandra.assert_dev(kandra.campaign());
select set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true),
  set_config('alea.test_readers',array[kandra.id('user-magiker'),kandra.id('user-tjuv'),kandra.id('user-anka')]::text,true),
  set_config('alea.test_fight',(select id::text from public.combat_instances
    where campaign_id=kandra.campaign() and status='active' and settings->>'origin'='adventure' limit 1),true);
set local role authenticated;
do $$
declare
 f uuid:=current_setting('alea.test_fight')::uuid;
 identities uuid[]:=current_setting('alea.test_readers')::uuid[];
 tabs uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
 revisions bigint[]:=array[null,null,null]::bigint[];
 sample_ms numeric[]:='{}'; started timestamptz; response jsonb; packet jsonb;
begin
 for i in 1..20 loop
   for j in 1..3 loop
     perform set_config('request.jwt.claim.sub',identities[j]::text,true);
     packet:=jsonb_build_object('frames','[]'::jsonb,'connected',true,'requests',i,'rejoins',0,
       'rehearsal',jsonb_build_object('tab',tabs[j],'seq',i,'hidden',false,'frames',i*600,'seconds',i*10,
         'fps',59.9,'attacks',i,'cameraFrames',i*130,'cameraFps',58.3,'wounds',i/2,'gaps',0,'p95',17,'rolls',i*3,
         'moves',i,'requests',i,'busy',10,'longest',21,'measured',i,'late',0,'serverMax',132,'receiveMax',35));
     started:=clock_timestamp();
     response:=public.encounter_sync(f,revisions[j],packet);
     sample_ms:=array_append(sample_ms,1000*extract(epoch from clock_timestamp()-started));
     if response->'accepted' is distinct from 'true'::jsonb or response->>'revision' is null then
        raise exception 'Sync failed for client % at step %',j,i;
     end if;
     revisions[j]:=(response->>'revision')::bigint;
   end loop;
 end loop;
 perform set_config('alea.test_ms',sample_ms::text,true);
end $$;
reset role;
select count(*) as accepted,round(percentile_disc(.50) within group(order by t),2) as median_ms,
 round(percentile_disc(.95) within group(order by t),2) as p95_ms,round(max(t),2) as max_ms
from unnest(current_setting('alea.test_ms')::numeric[]) t;
rollback;
