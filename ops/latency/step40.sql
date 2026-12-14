-- Kandra DEV only. Run after setup.sql on an idle disposable fixture.
-- This measures SQL on one connection. It does not time the network or client.
-- Each sample rolls back the preceding action and the move together.
begin;
set local statement_timeout='18s';
set local lock_timeout='400ms';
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
 ) or (select count(*) in (4,7) and bool_and(user_id in (gm,kandra.id('user-magiker'),
         kandra.id('user-tjuv'),kandra.id('user-anka'),kandra.id('user-probe4'),kandra.id('user-probe5'),kandra.id('user-probe6'))) from public.campaign_members
         where campaign_id=campaign) is not true then raise exception 'Wrong fixture'; end if;
 perform set_config('probe.actor',actor::text,true);
 perform set_config('probe.fight',fight::text,true);
 perform set_config('request.jwt.claim.sub',gm::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gm,'role','authenticated')::text,true);
end $$;
select set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true);set local role authenticated;
do $m$
declare a uuid:=current_setting('probe.actor')::uuid;f uuid:=current_setting('probe.fight')::uuid;
 b uuid;cp uuid; t timestamptz; z jsonb; ms numeric; actions text[]:=array['idle','dice','loss','turn']; prev text; rs jsonb:='[]'; cost numeric;
begin
 select campaign_id into strict cp from public.combat_instances where id=f;
 select id into strict b from public.combatants where combat_id=f and q=8;
 for i in 0..71 loop
  prev=actions[1+case when i%8<4 then i%4 else 3-i%4 end];
  begin
   t=clock_timestamp();
   case prev
    when 'dice' then perform public.share_adventure_roll(f,a,b,'attack','result','[[20,7]]',false,null);
    when 'loss' then insert into public.combat_log(combat_id,campaign_id,round_number,phase,event_type,message,details,actor_id,target_id,player_visible)
      values(f,cp,1,'damage','damage','Kandra latency fixture','{"kp_before":10,"kp_after":9}',a,b,true);
    when 'turn' then update public.combat_instances set active_actor_id=b where id=f;update public.combat_instances set active_actor_id=a where id=f;
    else null;
   end case;
   cost=extract(epoch from clock_timestamp()-t)*1000;
   t=clock_timestamp();
   z=public.move_adventure_combatant(a,4,4,500,'[{"q":5,"r":4}]');
   ms=extract(epoch from clock_timestamp()-t)*1000;
   if (z @> '{"q":5,"r":4,"movement_remaining":499,"spent":1}') is not true then raise exception 'unexpected'; end if;
   rs=rs||jsonb_build_object('i',i,'prev',prev,'ms',ms,'cost',cost);
   raise sqlstate 'PZ001';
  exception when sqlstate 'PZ001' then null;
  end;
 end loop;
 perform set_config('probe.measure',rs::text,true);
end $m$;
reset role;
-- Discard the first eight samples. Keep preceding turn pairs separate from single actions.
with samples as (
 select * from jsonb_to_recordset(current_setting('probe.measure')::jsonb)
   as s(i int,prev text,ms numeric,cost numeric) where i>=8
)
select prev,count(*) as n,percentile_disc(array[0.5,0.95,1]) within group(order by ms) move_ms,
 percentile_disc(array[0.5,0.95,1]) within group(order by cost) prior_ms
from samples group by prev order by prev;
rollback;
