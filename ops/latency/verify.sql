-- Run after setup. Exercise the installed trigger, including negative cases.
begin;
select kandra.assert_dev(kandra.campaign());
do $$
declare f uuid:=kandra.id('latency-fight-v54'); a uuid:=kandra.id('latency-1');
 b uuid:=kandra.id('latency-2'); h uuid:=kandra.id('latency-3');
 u uuid:=kandra.id('user-magiker'); v uuid:=kandra.id('user-tjuv');
 prefix text:='alea-cues:'||f||':'; n int;
begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not private.adventure_cue_topic_allowed(prefix||u) or private.adventure_cue_topic_allowed(prefix||v)
   then raise exception 'Wrong inbox scope'; end if;
 select count(*) into n from realtime.messages where topic like prefix||'%';
 perform private.adventure_emit(f,a,h,'dice','{}');
 perform private.adventure_emit(f,h,b,'dice','{}');
 update public.combatants set state=state||'{"in_reserve":true}' where id=b;
 perform private.adventure_emit(f,a,b,'dice','{}');
 update public.combatants set state=state-'in_reserve' where id=b;
 insert into public.combat_log(combat_id,campaign_id,round_number,phase,event_type,message,details,actor_id,target_id,player_visible)
 values(f,kandra.id('latency-campaign'),1,'damage','damage','private','{"kp_before":8,"kp_after":1}',a,b,false);
 update public.combat_instances set active_actor_id=h where id=f;
 if (select count(*) from realtime.messages where topic like prefix||'%')<>n then raise exception 'Hidden cue escaped';end if;
 delete from public.campaign_members where campaign_id=kandra.id('latency-campaign') and user_id=u;
 if private.adventure_cue_topic_allowed(prefix||u) then raise exception 'Removed member retained access';end if;
 perform private.adventure_emit(f,a,b,'dice','{"kind":"attack"}');
 if (select count(*) from realtime.messages where topic like prefix||'%')<>n+3
    or exists(select from realtime.messages where topic=prefix||u and inserted_at>=transaction_timestamp())
    then raise exception 'Recipient check failed';end if;
 update public.game_sessions set status='closed',ended_at=now() where id=kandra.id('latency-session');
 perform private.adventure_emit(f,a,b,'dice','{}');
 if (select count(*) from realtime.messages where topic like prefix||'%')<>n+3 then raise exception 'Closed session escaped';end if;
end $$;
rollback;
