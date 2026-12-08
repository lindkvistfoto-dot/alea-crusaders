-- Only the server can publish. Each viewer has a separate private inbox.
-- Membership is evaluated at dispatch, even if an old socket remains joined.
create or replace function private.adventure_cue_topic_allowed(channel_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select case when channel_name ~ '^alea-cues:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9a-f-]{36}$'
 then split_part(channel_name,':',3)=auth.uid()::text
   and private.adventure_live_access(split_part(channel_name,':',2)::uuid)
 else false end
$$;
revoke all on function private.adventure_cue_topic_allowed(text) from public,anon;
grant execute on function private.adventure_cue_topic_allowed(text) to authenticated;
drop policy if exists adventure_receive_cue on realtime.messages;
create policy adventure_receive_cue on realtime.messages for select to authenticated
using (extension='broadcast' and topic=(select realtime.topic()) and
  private.adventure_cue_topic_allowed((select realtime.topic())));

create or replace function private.adventure_push_cue() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  fight uuid; actor uuid; target uuid; campaign uuid; recipient uuid;
  cue jsonb; loss integer; previous_topic text:=current_setting('realtime.topic',true);
begin
  if tg_table_name='adventure_live_events' then
    fight:=new.encounter_id; actor:=new.actor_id; target:=new.target_id;
    if new.kind not in ('move','dice') then return null; end if;
    if new.kind='move' and not private.adventure_motion_visible(fight,actor,new.payload) then return null; end if;
    -- Board-only revisions can intervene. Only paint immediately if the
    -- preceding animation was received, otherwise use ordered catch-up.
    cue:=jsonb_build_object('kind',new.kind,'revision',new.revision,'data',new.payload,
      'previous',(select max(v.revision) from private.adventure_live_events v
                  where v.encounter_id=fight and v.revision<new.revision
                    and v.moved_at>clock_timestamp()-interval '15 seconds'));
  elsif tg_table_name='combat_log' then
    fight:=new.combat_id; actor:=new.actor_id; target:=new.target_id;
    if target is null or new.player_visible is not true or new.phase<>'damage' then return null; end if;
    loss:=(new.details->>'kp_before')::integer-(new.details->>'kp_after')::integer;
    if loss is null or loss<=0 or (new.details->>'kp_after')::integer<0 then return null; end if;
    -- Never send the full log, remaining enemy HP, names or private notes.
    cue:=jsonb_build_object('kind','loss','logId',new.id,'data',loss);
  else
    fight:=new.id; actor:=new.active_actor_id;
    if actor is null then return null; end if;
    cue:=jsonb_build_object('kind','turn','data',new.round_number);
  end if;
  select i.campaign_id into campaign from public.combat_instances i
    join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
    join public.game_sessions s on s.id=i.session_id and s.campaign_id=i.campaign_id
    where i.id=fight and i.status='active' and s.status='active'
      and i.settings->>'origin'='adventure' and m.player_visible
      and (i.settings->>'position_scope' is distinct from 'battle' or m.fully_revealed);
  if campaign is null or (actor is not null and not private.adventure_live_actor(fight,actor))
     or (target is not null and not private.adventure_live_actor(fight,target)) then return null; end if;
  cue:=cue||jsonb_build_object('fight',fight,'actor',actor,'target',target,
    'sentAt',floor(extract(epoch from clock_timestamp())*1000)::bigint);
  for recipient in select user_id from public.campaign_members where campaign_id=campaign loop
    perform realtime.send(cue,'cue','alea-cues:'||fight::text||':'||recipient::text,true);
  end loop;
  perform set_config('realtime.topic',coalesce(previous_topic,''),true);
  return null;
exception when others then
  -- A failed animation must never roll back a legal game action.
  raise warning 'Adventure cue unavailable (%)',sqlstate;
  return null;
end $$;
revoke all on function private.adventure_push_cue() from public,anon,authenticated;

create or replace trigger adventure_direct_event after insert on private.adventure_live_events
  for each row execute function private.adventure_push_cue();
create or replace trigger adventure_direct_loss after insert on public.combat_log
  for each row when (new.player_visible and new.phase='damage')
  execute function private.adventure_push_cue();
create or replace trigger adventure_direct_turn after update on public.combat_instances
  for each row when (new.active_actor_id is distinct from old.active_actor_id)
  execute function private.adventure_push_cue();
