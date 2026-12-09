-- Reuse the very same backend and statements across three identities.
-- A cached plan must not cache an earlier caller's projection.
begin;
select kandra.assert_dev(kandra.campaign());
select set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true),
       set_config('probe.viewer',kandra.id('user-magiker')::text,true),
       set_config('probe.other',gen_random_uuid()::text,true),
       set_config('probe.gm',kandra.id('user-sl')::text,true);
set local role authenticated;
do $$
declare f uuid:='c6204268-7835-4775-b539-1037a198482d';
 c uuid:='bb40ffad-3691-5335-a47e-0d35f0cda7d8';
 s uuid:='cded19ec-cdcc-b065-4122-a861558aa833';
 m uuid:='0b06e1ee-be83-3901-a21c-16635c478b77';
 keys text[]; b jsonb; batch jsonb; who text;
begin
 perform set_config('request.jwt.claim.sub',current_setting('probe.gm'),true);
 select array_agg(source_instance_key) into keys from public.combatants where combat_id=f;
 foreach who in array array['gm','other','viewer','other','viewer'] loop
   perform set_config('request.jwt.claim.sub',current_setting('probe.'||who),true);
   b:=public.encounter_board(f,c,s,m,keys,'{}');
   batch:=public.read_adventure_live(f,null);
   if who='other' then
     if b is not null or batch is not null then raise exception 'Prior viewer leaked';end if;
   elsif jsonb_array_length(b->'actors') is distinct from 2 or b::text like '%Prov 3%' or batch is null then
     raise exception 'Wrong visible state for %',who;
   else
     if public.encounter_board(f,c,s,m,keys,b->'tags')->'changed' is distinct from '[]'::jsonb then
       raise exception 'Unchanged history was retransmitted';
     end if;
   end if;
 end loop;
end $$;
rollback;
