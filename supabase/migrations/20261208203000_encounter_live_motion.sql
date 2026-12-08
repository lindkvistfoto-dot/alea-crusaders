-- Only a revision crosses the socket. Fetch recent, authorised paths separately.
create table public.adventure_live_signals (
  encounter_id uuid primary key references public.combat_instances(id) on delete cascade,
  revision bigint not null, state_revision bigint not null default 0
);
alter table public.adventure_live_signals enable row level security;
revoke all on public.adventure_live_signals from public,anon,authenticated;
grant select on public.adventure_live_signals to authenticated;
-- Keep the scope identical for initial reads and the Realtime RLS check.
create function private.adventure_live_access(fight uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
   select from public.combat_instances i
   join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
   join public.game_sessions s on s.id=i.session_id and s.campaign_id=i.campaign_id
   where i.id=fight and i.status='active' and s.status='active'
     and i.settings->>'origin'='adventure' and m.player_visible
     and (i.settings->>'position_scope' is distinct from 'battle' or m.fully_revealed)
     and (private.is_campaign_member(i.campaign_id) or private.is_campaign_gm(i.campaign_id) or private.is_admin()))
$$;
revoke all on function private.adventure_live_access(uuid) from public,anon;
grant execute on function private.adventure_live_access(uuid) to authenticated;
create policy read_active_motion on public.adventure_live_signals for select to authenticated
  using (private.adventure_live_access(encounter_id));
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.adventure_live_signals;
  end if;
end $$;

create table private.adventure_live_events (
  encounter_id uuid references public.combat_instances(id) on delete cascade,
  revision bigint not null,
  actor_id uuid not null references public.combatants(id) on delete cascade,
  target_id uuid references public.combatants(id) on delete cascade,
  kind text not null, payload jsonb not null,
  moved_at timestamptz not null default clock_timestamp(),
  primary key(encounter_id,revision)
);
revoke all on private.adventure_live_events from public,anon,authenticated;

-- Check every segment, including bends, both at commit and at replay.
create function private.adventure_motion_visible(fight uuid,actor uuid,path jsonb)
returns boolean language sql stable set search_path='' as $$
 select exists(
   select from public.combat_instances i
   join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
   join public.combatants a on a.combat_id=i.id and a.campaign_id=i.campaign_id
   where i.id=fight and a.id=actor and a.visible_to_players and m.player_visible
     and i.status='active' and i.settings->>'origin'='adventure'
     and case when i.settings->>'position_scope'='battle' then m.fully_revealed
       else exists(select from public.adventure_map_figures f where f.id::text=a.source_instance_key
         and f.map_id=m.id and f.session_id=i.session_id and f.campaign_id=i.campaign_id and f.player_visible
         and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r))
       and (m.fully_revealed or not exists(
         select from generate_series(1,jsonb_array_length(path)-1) s
         where private.adventure_trail_visible(m.id,m.campaign_id,
           jsonb_build_array(path->(s-1),path->s)) is not true))
     end
 )
$$;
revoke all on function private.adventure_motion_visible(uuid,uuid,jsonb) from public,anon,authenticated;

-- A single counter per encounter serialises concurrent commits. A second
-- watermark lets dice-only signals skip the expensive full board reload.
create function private.adventure_notify(fight uuid, board boolean) returns bigint
language sql set search_path='' as $$
 insert into public.adventure_live_signals as s values(fight,1,board::int)
 on conflict(encounter_id) do update set revision=s.revision+1,
   state_revision=s.state_revision+board::int returning revision
$$;
revoke all on function private.adventure_notify(uuid,boolean) from public,anon,authenticated;

create function private.adventure_emit(fight uuid,actor uuid,target uuid,kind text,data jsonb)
returns void language plpgsql set search_path='' as $$
declare rev bigint;
begin
 rev=private.adventure_notify(fight,kind='move');
 insert into private.adventure_live_events(encounter_id,revision,actor_id,target_id,kind,payload)
 values(fight,rev,actor,target,kind,data);
 delete from private.adventure_live_events where encounter_id=fight and
   (moved_at<clock_timestamp()-interval '15 seconds' or revision<=rev-64);
end $$;
revoke all on function private.adventure_emit(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;

create function private.adventure_live_actor(fight uuid,actor uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select from public.combatants a
   where a.id=actor and a.combat_id=fight and a.visible_to_players
     and a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
     and (private.adventure_motion_visible(fight,actor,'[]'::jsonb) or
       (a.source_instance_key like 'summon:%' and exists(select from public.read_adventure_eldsalamander_poses(fight) p where p.combatant_id=actor))))
$$;
revoke all on function private.adventure_live_actor(uuid,uuid) from public,anon,authenticated;

-- The GM can send only enumerated presentation cues and actual die faces.
-- No free text, character sheets, thresholds, notes or client-provided paths.
create function public.share_adventure_roll(p_encounter uuid,p_actor uuid,p_target uuid,
 p_kind text,p_stage text,p_faces jsonb,p_confirmation boolean,p_outcome text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.combat_instances i where i.id=p_encounter and
   (private.is_campaign_gm(i.campaign_id) or private.is_admin())) then
   raise exception 'Endast SL kan dela slag.' using errcode='42501';
 end if;
 if not private.adventure_live_actor(p_encounter,p_actor) or
    (p_target is not null and not private.adventure_live_actor(p_encounter,p_target)) then return; end if;
 if p_kind is null or p_kind not in ('attack','melee','ranged','parry','shield','damage','body','durability','magic','resist','antimagic','fumble')
    or p_stage is null or p_stage not in ('rolling','result','outcome')
    or (p_outcome is not null and p_outcome not in ('success','fail','perfect','special','fumble','head','chest','abdomen','left_arm','right_arm','left_leg','right_leg'))
    or jsonb_typeof(p_faces) is distinct from 'array' or jsonb_array_length(p_faces)>40
    or (p_stage='result')<>(jsonb_array_length(p_faces)>0)
    or exists(select from jsonb_array_elements(p_faces) f where
      jsonb_typeof(f) is distinct from 'array' or jsonb_array_length(f)<>2
      or jsonb_typeof(f->0) is distinct from 'number' or jsonb_typeof(f->1) is distinct from 'number'
      or (f->>0)::int not in (3,4,6,8,10,20,100) or (f->>1)::int not between 1 and (f->>0)::int)
 then raise exception 'Ogiltigt slag.'; end if;
 perform private.adventure_emit(p_encounter,p_actor,p_target,'dice',jsonb_build_object(
   'kind',p_kind,'stage',p_stage,'faces',p_faces,'confirmation',p_confirmation,'outcome',p_outcome));
end $$;
revoke all on function public.share_adventure_roll(uuid,uuid,uuid,text,text,jsonb,boolean,text) from public,anon;
grant execute on function public.share_adventure_roll(uuid,uuid,uuid,text,text,jsonb,boolean,text) to authenticated;

-- NULL cursor establishes a baseline on entry. Recheck visibility even if a
-- token or map was hidden between the original event and the viewer's read.
create function public.read_adventure_live(p_encounter uuid,p_after bigint)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',coalesce(s.revision,0),'state',coalesce(s.state_revision,0),
   'events',coalesce((select jsonb_agg(jsonb_build_object('revision',v.revision,'actor',v.actor_id,
     'target',v.target_id,'kind',v.kind,'data',v.payload) order by v.revision)
    from private.adventure_live_events v where v.encounter_id=e.id and v.revision>p_after
      and v.moved_at>statement_timestamp()-interval '15 seconds'
      and private.adventure_live_actor(e.id,v.actor_id)
      and (v.target_id is null or private.adventure_live_actor(e.id,v.target_id))
      and case when v.kind='move' then private.adventure_motion_visible(e.id,v.actor_id,v.payload) else true end
   ),'[]'::jsonb))
 from public.combat_instances e left join public.adventure_live_signals s on s.encounter_id=e.id
 where e.id=p_encounter and private.adventure_live_access(e.id)
$$;
revoke all on function public.read_adventure_live(uuid,bigint) from public,anon;
grant execute on function public.read_adventure_live(uuid,bigint) to authenticated;

-- Reuse the normal filtered board/log reads for damage, initiative and turns.
create function private.adventure_board_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare fight uuid;
begin
 if tg_table_name='combat_instances' then fight=new.id;
 else fight=new.combat_id; end if;
 if exists(select from public.combat_instances i where i.id=fight and i.status='active'
   and i.settings->>'origin'='adventure') then perform private.adventure_notify(fight,true); end if;
 return null;
end $$;
revoke all on function private.adventure_board_changed() from public,anon,authenticated;
create trigger adventure_live_turn after update on public.combat_instances for each row
 when ((old.phase,old.round_number,old.active_actor_id,old.active_responder_id,old.status)
   is distinct from (new.phase,new.round_number,new.active_actor_id,new.active_responder_id,new.status))
 execute function private.adventure_board_changed();
create trigger adventure_live_log after insert or update on public.combat_log for each row
 when (new.player_visible) execute function private.adventure_board_changed();
create trigger adventure_live_health after update on public.combatants for each row
 when ((old.visible_to_players or new.visible_to_players) and
   (old.current_kp,old.status,old.visible_to_players) is distinct from (new.current_kp,new.status,new.visible_to_players))
 execute function private.adventure_board_changed();

-- Preserve the existing movement checks and engine. Record only the travelled
-- prefix when an effect stops the actor. A failed transaction emits nothing.
create or replace function public.move_adventure_combatant(p_combatant_id uuid,p_from_q integer,p_from_r integer,
  p_expected_remaining numeric,p_path jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.combatants; i public.combat_instances; f public.adventure_map_figures;
  m public.campaign_maps; route jsonb; result jsonb;
begin
  select * into strict c from public.combatants where id=p_combatant_id for update;
  select * into strict i from public.combat_instances where id=c.combat_id and settings->>'origin'='adventure' and status='active';
  if (private.is_campaign_gm(i.campaign_id) or private.is_admin()) is not true then
    raise exception 'Endast SL kan flytta en kombattant.' using errcode='42501';
  end if;
  if i.settings->>'position_scope'='battle' then
    f.q=c.q;f.r=c.r;
  else
    select * into strict f from public.adventure_map_figures where id=c.source_instance_key::uuid
      and map_id=i.map_id and session_id=i.session_id for update;
  end if;
  if (f.q,f.r) is distinct from (p_from_q,p_from_r) then raise exception 'Figuren har flyttats.'; end if;
  select * into strict m from public.campaign_maps where id=i.map_id;
  select jsonb_agg(jsonb_build_array(h->'q',h->'r') order by step) into route
    from jsonb_array_elements(p_path) with ordinality cells(h,step);
  perform private.adventure_check_path(m,f,route);
  perform set_config('alea.adventure_path_actor',c.id::text,true);
  result=public.alea_move_multhex(c.id,p_from_q,p_from_r,p_expected_remaining,p_path);
  perform set_config('alea.adventure_path_actor','',true);
  -- Also wake the existing polling fallback, including on separate boards.
  update public.combat_instances set updated_at=clock_timestamp() where id=i.id;
  select jsonb_agg(jsonb_build_array((h->>0)::int,(h->>1)::int) order by step) into route
  from jsonb_array_elements(route) with ordinality cells(h,step)
  where not coalesce((result->>'interrupted')::boolean,false)
     or step <= (select min(n) from jsonb_array_elements(route) with ordinality x(cell,n)
                where (cell->>0)::int=(result->>'q')::int and (cell->>1)::int=(result->>'r')::int);
  route=jsonb_build_array(jsonb_build_array(p_from_q,p_from_r))||route;
  if route->-1=jsonb_build_array((result->>'q')::int,(result->>'r')::int)
     and private.adventure_motion_visible(i.id,c.id,route) then
    perform private.adventure_emit(i.id,c.id,null,'move',route);
  end if;
  return result;
end $$;
notify pgrst,'reload schema';
