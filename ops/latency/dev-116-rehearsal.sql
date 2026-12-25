-- Only for DEV. The existing receipt RPC and private GM topics are reused.
-- No changes to grants, role checks, normal frame receipts or polling cadence.
select kandra.assert_dev(kandra.campaign());

-- No client writes to a broadcast inbox. Derive sender and destinations here.
create or replace function private.encounter_receipt(f uuid, report jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare stats jsonb; dest uuid; clean jsonb; prior text:=current_setting('realtime.topic',true);
begin
 if auth.uid() is null or not private.adventure_live_access(f) or octet_length(report::text)>8192
    or jsonb_typeof(report->'frames') is distinct from 'array' or jsonb_array_length(report->'frames')>64
 then raise insufficient_privilege; end if;
 select jsonb_build_object('fight',f,'user',auth.uid(),'connected',(report->>'connected')::boolean,
   'rejoins',(report->>'rejoins')::integer,'requests',(report->>'requests')::integer,
   'frames',coalesce(jsonb_agg(jsonb_build_object('key',x->>'key','at',(x->>'at')::bigint))
     filter(where x->>'key' ~ '^(r[0-9]{1,19}|l[0-9]{1,19}|[0-9a-f-]{36})$'),'[]'::jsonb))
 into clean from jsonb_array_elements(report->'frames') x;
 -- Bounded optional summary only. The client cannot choose a recipient,
 -- send free text, set its user or introduce new fields through this envelope.
 if jsonb_typeof(report->'rehearsal')='object' and
    report#>>'{rehearsal,tab}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' and
    jsonb_typeof(report#>'{rehearsal,hidden}')='boolean' then
   select jsonb_object_agg(k,v) into stats
   from jsonb_each(report->'rehearsal') as entry(k,v)
   where k in ('seq','seconds','frames','fps','p95','longest','gaps','busy','cameraFrames','cameraFps',
     'attacks','closeups','wounds','rolls','moves','requests','errors','rpcMax','receiveMax',
     'serverMax','late','measured','longTasks','taskMax')
     and jsonb_typeof(v)='number' and v::text ~ '^[0-9]{1,10}([.][0-9])?$'
     and v<='2147483647'::jsonb;
   if stats ?& array['seq','seconds','frames'] then
     clean:=clean||jsonb_build_object('rehearsal',stats||jsonb_build_object(
       'tab',report#>>'{rehearsal,tab}','hidden',report#>'{rehearsal,hidden}'));
   end if;
 end if;
 for dest in select m.user_id from public.campaign_members m join public.combat_instances i
   on i.campaign_id=m.campaign_id where i.id=f and m.role='gm'
 loop perform realtime.send(clean,'receipt','alea-cues:'||f||':'||dest,true); end loop;
 perform set_config('realtime.topic',coalesce(prior,''),true);
end $$;
