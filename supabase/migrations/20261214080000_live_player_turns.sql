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

-- A summon has no adventure_map_figures UUID. Use its own cell on shared
-- maps, retaining the segment-by-segment discovery check for every route.
create or replace function private.adventure_motion_visible(fight uuid,actor uuid,path jsonb)
returns boolean language sql stable set search_path='' as $$
 select exists(
   select from public.combat_instances i
   join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
   join public.combatants a on a.combat_id=i.id and a.campaign_id=i.campaign_id
   where i.id=fight and a.id=actor and a.visible_to_players and m.player_visible
     and i.status='active' and i.settings->>'origin'='adventure'
     and case when i.settings->>'position_scope'='battle' then m.fully_revealed
       else ((a.source_instance_key like 'summon:%' and a.status<>'removed'
         and coalesce(a.state->>'in_reserve','false')<>'true'
         and private.adventure_figure_discovered(m.id,m.campaign_id,a.q,a.r))
       or exists(select from public.adventure_map_figures f where f.id::text=a.source_instance_key
         and f.map_id=m.id and f.session_id=i.session_id and f.campaign_id=i.campaign_id and f.player_visible
         and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r)))
       and (m.fully_revealed or not exists(
         select from generate_series(1,jsonb_array_length(path)-1) s
         where private.adventure_trail_visible(m.id,m.campaign_id,
           jsonb_build_array(path->(s-1),path->s)) is not true))
     end
 )
$$;
revoke all on function private.adventure_motion_visible(uuid,uuid,jsonb) from public,anon,authenticated;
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
  if i.settings->>'position_scope'='battle' or c.source_instance_key like 'summon:%' then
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

-- Keep the existing RPC name for cached clients. Any of the four NPC
-- templates can now acquire a published standard figure independently.
create or replace function public.read_adventure_eldsalamander_poses(p_encounter uuid)
returns table(combatant_id uuid, image_path text)
language sql stable security definer set search_path='' as $$
 select actor.id, pose.image_path
 from public.combat_instances fight
 join public.game_sessions session on session.id=fight.session_id and session.campaign_id=fight.campaign_id
 join public.campaign_maps map on map.id=fight.map_id and map.campaign_id=fight.campaign_id
 join public.combatants actor on actor.combat_id=fight.id and actor.campaign_id=fight.campaign_id
 join public.campaign_npcs template on template.id=actor.source_id and template.campaign_id=fight.campaign_id
 join public.combatant_battle_poses pose on pose.combatant_id=template.id and pose.combatant_type='campaign-npc'
 where fight.id=p_encounter and fight.status='active' and session.status='active'
   and fight.settings->>'origin'='adventure'
   and actor.source_type='npc' and (actor.source_instance_key like 'summon:%' or actor.state->>'summon_bond'=actor.source_instance_key)
   and actor.state->>'summon_template_key'=template.npc_key
   and actor.state->>'summoning_action_id' is not null
   and actor.status not in ('dead','removed') and actor.current_kp>0
   and actor.state->>'in_reserve'='false'
   and template.npc_key in ('eldsalamander_frammanad','sylf_frammanad','gnom_frammanad','undin_frammanad')
   and pose.pose_key='standard' and pose.publication_status='published' and pose.is_active
   and pose.image_path ~ ('^hermes/battle-pose-cutout/'||pose.id::text||'/[a-f0-9]{64}\.webp$')
   and (private.is_campaign_gm(fight.campaign_id) or private.is_admin()
     or (private.is_campaign_member(fight.campaign_id) and actor.visible_to_players and map.player_visible
       and case when fight.settings->>'position_scope'='battle' then map.fully_revealed
         else private.adventure_figure_discovered(map.id, map.campaign_id, actor.q, actor.r) end))
 order by actor.id
$$;

-- An NPC template is shared. Each cast instance keeps its own figure, current
-- vitals and remaining game rounds. No wall clock runs while the group is away.
create table private.adventure_summons (
 id uuid primary key,
 campaign uuid not null references public.campaigns on delete cascade,
 caster uuid references public.characters on delete set null,
 last_actor uuid not null references public.combatants on delete cascade,
 fighting uuid references public.combat_instances on delete set null,
 remaining integer check (remaining>0),
 visible boolean not null
);
create index adventure_summons_caster on private.adventure_summons(caster);
create index adventure_summons_actor on private.adventure_summons(last_actor);
create index adventure_summons_campaign on private.adventure_summons(campaign);
create index adventure_summons_fighting on private.adventure_summons(fighting);
revoke all on private.adventure_summons from public,anon,authenticated;

-- A returning summon may no longer have its original caster combatant in
-- this encounter. Resolve the saved link through current character ownership.
create function private.turn_roster(fight uuid, viewer uuid)
returns table(id uuid, owned boolean, summoned boolean)
language sql stable set search_path='' as $$
 with recursive roster as materialized (
   select a.* from public.combatants a join public.combat_instances i
     on i.id=a.combat_id and i.campaign_id=a.campaign_id where i.id=fight
 ), controlled(id) as (
   select a.id from roster a
   left join private.adventure_summons b on b.fighting=fight and b.campaign=a.campaign_id
     and b.id::text=a.state->>'summon_bond' and a.source_type='npc'
   join public.characters c on c.id=case when a.source_type='character' then a.source_id else b.caster end
     and c.campaign_id=a.campaign_id
   join public.campaign_members m on m.campaign_id=c.campaign_id and m.user_id=c.owner_id
   where c.is_npc is not true and c.owner_id=viewer and m.role='player'
   union
   select a.id from controlled caster join roster a on a.state->>'summoner_id'=caster.id::text
   where a.source_type='npc' and a.state->>'summon_controller'='summoner'
     and split_part(a.source_instance_key,':',1)='summon'
     and split_part(a.source_instance_key,':',2)=a.state->>'summoning_action_id'
 )
 select a.id, c.id is not null and a.status<>'dead', a.state->>'summoning_action_id' is not null
 from roster a left join controlled c on c.id=a.id
 where a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
   and coalesce(a.state->>'summon_dismissed','false')<>'true'
   and private.adventure_motion_visible(fight,a.id,'[]'::jsonb)
$$;

revoke all on function private.turn_roster(uuid,uuid) from public,anon,authenticated;

-- Exactly one outstanding decision per encounter. No automatic replay after
-- a browser disconnects midway through a roll. The GM can always intervene.
create table private.adventure_turn_mail (
  fight uuid primary key references public.combat_instances on delete cascade,
  ticket uuid not null, sender uuid not null, actor uuid not null, command jsonb not null,
  snapshot text not null, phase text not null, expires timestamptz not null, reader uuid
);
revoke all on private.adventure_turn_mail from public,anon,authenticated;

-- Compare actual persisted changes, including actions which do not touch the
-- encounter timestamp. A cancelled dialog or a rejected roll cannot report success.
create function private.turn_version(fight uuid) returns text
language sql stable set search_path='' as $$
 select md5(concat_ws('/',x.xmin::text,
   (select string_agg(a.id::text||a.xmin::text,',' order by a.id) from public.combatants a where a.combat_id=x.id),
   (select string_agg(a.id::text||a.xmin::text,',' order by a.id) from public.combat_actions a where a.combat_id=x.id)))
 from public.combat_instances x where x.id=fight
$$;
revoke all on function private.turn_version(uuid) from public,anon,authenticated;

create function private.adventure_player_turn(fight_id uuid, operation text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid=auth.uid(); gm boolean; i public.combat_instances; mail private.adventure_turn_mail;
  owner_id uuid; actor uuid; cmd jsonb; verb text; recipient uuid; visible uuid[]; owned uuid[]; summons uuid[];
  board text; version text; valid boolean; wake boolean=false; response jsonb; busy boolean;
begin
  if uid is null or operation is null or operation not in ('state','watch','send','claim','finish')
     or args is null or jsonb_typeof(args)<>'object' or octet_length(args::text)>4096 then
    raise exception 'Ogiltig begäran.' using errcode='42501';
  end if;
  if operation in ('send','claim','finish') then
    perform pg_advisory_xact_lock(hashtextextended(fight_id::text,418));
  end if;
  select * into i from public.combat_instances where id=fight_id;
  if not found or private.adventure_live_access(fight_id) is not true then
    raise exception 'Striden är inte tillgänglig.' using errcode='42501';
  end if;
  gm=coalesce(private.is_admin() or private.is_campaign_gm(i.campaign_id),false);
  if operation in ('watch','claim','finish') and not gm then
    raise exception 'Endast SL.' using errcode='42501';
  end if;
  select * into mail from private.adventure_turn_mail where fight=fight_id;
  busy=coalesce(mail.phase in ('queued','running') and mail.expires>clock_timestamp(),false);
  if operation='watch' then
    return jsonb_build_object('ticket',case when busy and mail.phase='queued' then mail.ticket end);
  end if;
  if operation='finish' then
    if mail.ticket is distinct from (args->>'ticket')::uuid or mail.reader is distinct from uid or mail.phase is distinct from 'running' then
      return '{}'::jsonb;
    end if;
    update private.adventure_turn_mail set phase=case when args->>'ok'='true' and mail.snapshot<>private.turn_version(fight_id) then 'done' else 'failed' end,
      command='{}' where fight=fight_id;
    wake=true; response='{}';
  else
    if operation='claim' then
      if not busy or mail.phase<>'queued' or mail.ticket is distinct from (args->>'ticket')::uuid then return '{}'::jsonb; end if;
      owner_id=mail.sender; actor=mail.actor; cmd=mail.command;
    else
      owner_id=uid; actor=(args->>'actor')::uuid; cmd=args->'command';
    end if;
    select coalesce(array_agg(r.id),'{}'),coalesce(array_agg(r.id) filter(where r.owned),'{}'),
      coalesce(array_agg(r.id order by r.id) filter(where r.summoned),'{}')
      into visible,owned,summons from private.turn_roster(fight_id,owner_id) r;
    board=private.turn_version(fight_id);
    version=md5(board||coalesce(mail.ticket::text,''));
    if operation='state' then
      return jsonb_build_object('version',version,'board',board,'owned',owned,'summons',summons,
        'round',i.round_number,'active',case when i.active_actor_id=any(visible) then i.active_actor_id end,
        'busy',busy,'ticket',case when mail.sender=uid then mail.ticket end,
        'result',case when mail.sender=uid then case when not busy and mail.phase in ('queued','running')
          then 'expired' else mail.phase end end);
    end if;
    verb=cmd->>'kind';
    valid=actor=any(owned) and i.phase='movement' and jsonb_typeof(cmd)='object'
      and (cmd->>'target' is null or (cmd->>'target')::uuid=any(visible))
      and case
        when verb in ('parry','pass','counter','declineCounter') then exists(
          select from public.combat_actions a where a.combat_id=i.id and a.campaign_id=i.campaign_id
            and a.id=(cmd->>'action')::uuid and a.player_visible and a.combatant_id=any(visible)
            and a.combatant_id=i.active_actor_id and case when verb in ('parry','pass') then
              a.round_number=i.round_number and a.action_type='attack' and a.target_combatant_id=actor
              and a.result->>'success'='true' and a.result->>'hit_resolved' is distinct from 'true'
              and a.result->>'parry_decision' is null and a.status<>'cancelled'
            else a.status='pending' and a.result->>'awaiting_antimagic'='true'
              and (verb='declineCounter' or (a.result->'antimagic_target_ids') ? (cmd->>'target')) end)
        else actor=i.active_actor_id and verb in ('move','end','select','cancelAttack','attack','weapon',
          'spell','prepare','cast','cancelSpell','grade','attribute','add','remove','center','radius','duration','equip','cancelEquip')
      end;
    if valid and verb in ('move','center') then
      valid=jsonb_typeof(cmd->'q')='number' and jsonb_typeof(cmd->'r')='number' and
        exists(select from public.campaign_maps m where m.id=i.map_id and
        (m.fully_revealed or private.adventure_figure_discovered(m.id,m.campaign_id,(cmd->>'q')::int,(cmd->>'r')::int)));
    end if;
    if valid and verb='move' then
      valid=jsonb_typeof(cmd->'path')='array' and jsonb_array_length(cmd->'path') between 1 and 161
        and private.adventure_motion_visible(i.id,actor,
          jsonb_build_array((select jsonb_build_array(a.q,a.r) from public.combatants a where a.id=actor))||(cmd->'path'));
    end if;
    if operation='send' then
      if valid is not true or busy or version is distinct from args->>'version' then
        raise exception 'Handlingen är inte tillgänglig. Kontrollera turen.' using errcode='42501';
      end if;
      insert into private.adventure_turn_mail(fight,ticket,sender,actor,command,snapshot,phase,expires)
      values(i.id,gen_random_uuid(),uid,actor,cmd,board,'queued',clock_timestamp()+interval '15 seconds')
      on conflict(fight) do update set ticket=excluded.ticket,sender=excluded.sender,actor=excluded.actor,
        command=excluded.command,snapshot=excluded.snapshot,phase='queued',expires=excluded.expires,reader=null
      returning * into mail;
      response=jsonb_build_object('ticket',mail.ticket); wake=true;
    elsif valid is true and board=mail.snapshot then
      update private.adventure_turn_mail set phase='running',reader=uid,expires=clock_timestamp()+interval '2 minutes' where fight=i.id;
      return jsonb_build_object('ticket',mail.ticket,'actor',actor,'command',cmd,'owned',owned,'visible',visible);
    else
      update private.adventure_turn_mail set phase='failed',command='{}' where fight=i.id;
      response='{}'; wake=true;
    end if;
  end if;
  if wake then
    -- Broadcast a wake-up only. Polling is sufficient if Realtime is down.
    begin
      for recipient in select m.user_id from public.campaign_members m where m.campaign_id=i.campaign_id loop
        perform realtime.send(jsonb_build_object('fight',i.id),'turn-control','alea-cues:'||i.id||':'||recipient,true);
      end loop;
    exception when others then null;
    end;
  end if;
  return response;
end $$;
revoke all on function private.adventure_player_turn(uuid,text,jsonb) from public,anon;
grant execute on function private.adventure_player_turn(uuid,text,jsonb) to authenticated;
create function public.adventure_player_turn(fight_id uuid, operation text, args jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.adventure_player_turn(fight_id,operation,args)
$$;
revoke all on function public.adventure_player_turn(uuid,text,jsonb) from public,anon;
grant execute on function public.adventure_player_turn(uuid,text,jsonb) to authenticated;


-- The casting round is partial. The first full SR is the creature's first
-- initiative round. Older active encounters derive the same limit on demand.
create function private.summon_last_round(a public.combatants) returns int
language sql stable set search_path='' as $$
 select coalesce((a.state->>'summon_last_round')::int,(
   select coalesce((x.result->>'cast_round')::int,x.round_number) +
     coalesce((x.source_data->>'effect_duration_rounds')::int,
       case when x.source_data->>'duration_text' ~* '^S\s*[x×*]\s*1\s*SR$'
         then greatest(1,(a.state->>'effect_grade')::int) end)
   from public.combat_actions x where x.combat_id=a.combat_id and x.id::text=a.state->>'summoning_action_id'
 ))
$$;

-- Restore an existing exploration figure when a fight starts on that map.
-- Keep the new initiative and the figure UUID used by map movement.
create function private.restore_adventure_summon() returns trigger
language plpgsql security definer set search_path='' as $$
declare b private.adventure_summons; a public.combatants; i public.combat_instances;
begin
 if new.source_type<>'npc' then return new; end if;
 select * into i from public.combat_instances where id=new.combat_id and settings->>'origin'='adventure';
 if not found or i.settings->>'position_scope'='battle' then return new; end if;
 select * into b from private.adventure_summons where campaign=i.campaign_id and id::text=new.source_instance_key for update;
 if not found then return new; end if;
 if b.fighting is not null and b.fighting<>i.id then raise exception 'Varelsen deltar redan i en strid.'; end if;
 select * into strict a from public.combatants where id=b.last_actor and source_id=new.source_id;
 new.side=a.side;new.current_kp=a.current_kp;new.max_kp=a.max_kp;new.current_psy=a.current_psy;new.max_psy=a.max_psy;
 new.movement_max=a.movement_max;new.movement_remaining=a.movement_max;new.flying=a.flying;
 new.controller_user_id=(select owner_id from public.characters where id=b.caster and campaign_id=b.campaign);
 new.state=(a.state-'initiative_rank'-'initiative_roll'-'initiative_total'-'summoner_id')||
   jsonb_strip_nulls(jsonb_build_object('initiative_rank',new.state->'initiative_rank','initiative_roll',new.state->'initiative_roll',
     'initiative_total',new.state->'initiative_total'))||
   jsonb_build_object('summon_bond',b.id,'in_reserve',false,'summon_last_round',i.round_number+b.remaining-1);
 update private.adventure_summons set fighting=i.id where id=b.id;
 return new;
end $$;
create trigger restore_adventure_summon before insert on public.combatants
 for each row execute function private.restore_adventure_summon();

-- One stable figure per instance. Ordinary map triggers still check bounds,
-- terrain and occupancy. If no adjacent cell works, keep it for SL placement.
create function private.place_summon(b private.adventure_summons, sess uuid, board uuid, x int, y int, nearby boolean)
returns boolean language plpgsql set search_path='' as $$
declare a public.combatants; pos record;
begin
 select * into strict a from public.combatants where id=b.last_actor;
 for pos in select * from (values (0,0),(1,0),(0,1),(-1,1),(-1,0),(0,-1),(1,-1)) d(q,r)
   where nearby or (q=0 and r=0) loop
   begin
     delete from public.adventure_map_figures where id=b.id and campaign_id=b.campaign;
     insert into public.adventure_map_figures(id,campaign_id,session_id,map_id,npc_id,name,race,gender,q,r,player_visible)
       values(b.id,b.campaign,sess,board,a.source_id,a.name_snapshot,a.state->>'race_name',a.state->>'gender',
         x+pos.q,y+pos.r,b.visible);
     return true;
   exception when unique_violation or raise_exception then
     if not nearby then raise; end if;
   end;
 end loop;
 return false;
end $$;

create function private.end_summon(bond uuid) returns void language plpgsql set search_path='' as $$
begin
 delete from public.adventure_map_figures f using private.adventure_summons b
   where b.id=bond and f.id=b.id and f.campaign_id=b.campaign;
 delete from private.adventure_summons where id=bond;
end $$;

create function private.continue_adventure_summons() returns trigger
language plpgsql security definer set search_path='' as $$
declare a public.combatants; b private.adventure_summons; anchor public.adventure_map_figures;
  bond uuid; hero uuid; last_sr int; left_sr int; finished bool;
begin
 if new.settings->>'origin' is distinct from 'adventure' then return new; end if;
 finished=new.status='completed' and old.status in ('active','paused');
 if not finished and not (new.status='active' and new.round_number>old.round_number) then return new; end if;
 for a in select * from public.combatants where combat_id=new.id and source_type='npc'
   and state->>'summoning_action_id' is not null and state->>'summon_controller'='summoner' loop
   bond=coalesce((a.state->>'summon_bond')::uuid,a.id);
   -- A client-supplied state field is never sufficient to consume or replace
   -- another campaign's figure. Only the server's current binding may return.
   if bond<>a.id and not exists(select from private.adventure_summons l
      join public.combatants prior on prior.id=l.last_actor and prior.source_id=a.source_id
      where l.id=bond and l.campaign=new.campaign_id and l.fighting=new.id) then continue; end if;
   if exists(select from private.adventure_summons l where l.id=bond and l.campaign<>new.campaign_id) then continue; end if;
   last_sr=private.summon_last_round(a);
   if not finished then
     if last_sr<new.round_number and a.status<>'dead' and a.state->>'summon_dismissed' is distinct from 'true' then
       update public.combatants set status='removed',state=state||'{"in_reserve":false,"summon_dismissed":true,"summon_expired":true}' where id=a.id;
       insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
        values(new.id,new.campaign_id,new.round_number,'movement',a.id,'summon_expired',a.name_snapshot||' försvinner när besvärjelsen upphör.','{}',a.visible_to_players);
     end if;
     continue;
   end if;
   if a.status='dead' or (a.status='removed' and a.state->>'in_reserve' is distinct from 'true') or a.current_kp<=0 or a.state->>'summon_dismissed'='true' or last_sr<new.round_number then
     perform private.end_summon(bond);continue;
   end if;
   -- Keep the current unfinished round. Casting itself never adds an extra full SR.
   left_sr=last_sr-new.round_number+1;
   if not (a.state ? 'summon_bond') and last_sr is not null then
     select least(left_sr,last_sr-coalesce((x.result->>'cast_round')::int,x.round_number)) into left_sr
       from public.combat_actions x where x.combat_id=new.id and x.id::text=a.state->>'summoning_action_id';
   end if;
   with recursive chain as (
     select id,source_type,source_id,state from public.combatants where id=a.id
     union
     select p.id,p.source_type,p.source_id,p.state from chain s join public.combatants p
       on p.id::text=s.state->>'summoner_id' and p.combat_id=new.id
   ) select coalesce(l.caster,case when s.source_type='character' then s.source_id end) into hero
     from chain s left join private.adventure_summons l on l.id::text=s.state->>'summon_bond' and l.campaign=new.campaign_id
     where l.caster is not null or s.source_type='character' limit 1;
   insert into private.adventure_summons(id,campaign,caster,last_actor,remaining,visible)
     values(bond,new.campaign_id,hero,a.id,case when left_sr is not null then greatest(1,left_sr) end,a.visible_to_players)
     on conflict(id) do update set fighting=null,last_actor=excluded.last_actor,remaining=excluded.remaining,visible=excluded.visible
     returning * into b;
   update public.adventure_map_figures set player_visible=b.visible where id=b.id and player_visible is distinct from b.visible;
   if new.settings->>'position_scope'='battle' or a.state->>'in_reserve'='true' then
     if exists(select from public.adventure_map_figures where id=b.id and session_id=new.session_id) then continue; end if;
     select * into anchor from public.adventure_map_figures where session_id=new.session_id and character_id=b.caster;
     if found then perform private.place_summon(b,new.session_id,anchor.map_id,anchor.q,anchor.r,true); end if;
   else
     if not exists(select from public.adventure_map_figures where id=b.id and session_id=new.session_id
       and map_id=new.map_id and q=a.q and r=a.r) then
       perform private.place_summon(b,new.session_id,new.map_id,a.q,a.r,true);
     end if;
   end if;
 end loop;
 return new;
end $$;
create trigger continue_adventure_summons after update of round_number,status on public.combat_instances
 for each row execute function private.continue_adventure_summons();

-- Bring a still-bound NPC onto a separate board before initiative is rolled.
-- Use a free neighbour, or leave it in the GM placement reserve if surrounded.
create or replace function public.play_prepared_adventure_encounter(
  p_campaign uuid,p_session uuid,p_map uuid,p_revision integer,p_scene uuid,p_actors jsonb,p_smi jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare fight uuid; b private.adventure_summons; hero public.combatants; a public.combatants;
  m public.campaign_maps; f public.adventure_map_figures; d record; placed boolean; actor_id uuid;
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan starta striden.' using errcode='42501';
  end if;
  select * into m from public.campaign_maps where id=p_map and campaign_id=p_campaign;
  perform 1 from public.campaign_map_settings where campaign_id=p_campaign and active_map_id=p_map for share;
  if not found then raise exception 'Gör kartan aktuell före Play.'; end if;
  fight:=public.open_prepared_adventure_encounter(p_campaign,p_session,p_map,p_revision,p_scene,p_actors);
  for b in select * from private.adventure_summons where campaign=p_campaign and fighting is null order by id for update loop
    select * into hero from public.combatants where combat_id=fight and source_type='character' and source_id=b.caster;
    if not found then continue; end if;
    select * into strict a from public.combatants where id=b.last_actor;
    b.visible=coalesce((select player_visible from public.adventure_map_figures where id=b.id),b.visible)
      and hero.visible_to_players;
    placed=false;f.q=hero.q;f.r=hero.r;
    for d in select hero.q+dx q,hero.r+dy r from (values (1,0),(0,1),(-1,1),(-1,0),(0,-1),(1,-1)) delta(dx,dy) loop
      if exists(select from public.combatants t where t.combat_id=fight and t.q=d.q and t.r=d.r and t.status<>'removed')
         or exists(select from public.combat_hexes h where h.combat_id=fight and h.q=d.q and h.r=d.r and h.movement_mode='blocked') then continue; end if;
      begin
        perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(d.q,d.r)));
        f.q=d.q;f.r=d.r;placed=true;exit;
      exception when raise_exception then null;
      end;
    end loop;
    actor_id=gen_random_uuid();
    insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,
      name_snapshot,side,controller_user_id,q,r,flying,visible_to_players,current_kp,max_kp,current_psy,max_psy,
      movement_max,movement_remaining,status,state,sort_order)
    values(actor_id,fight,p_campaign,'npc',a.source_id,'summon:'||(a.state->>'summoning_action_id')||':'||b.id,
      a.name_snapshot,hero.side,hero.controller_user_id,f.q,f.r,a.flying,b.visible,a.current_kp,a.max_kp,a.current_psy,a.max_psy,
      a.movement_max,a.movement_max,case when placed then 'active' else 'removed' end,
      (a.state-'initiative_rank'-'initiative_roll'-'initiative_total')||jsonb_build_object('summon_bond',b.id,
        'summoner_id',hero.id,'in_reserve',not placed,'summon_last_round',b.remaining),a.sort_order);
    update private.adventure_summons set fighting=fight where id=b.id;
    if placed and b.visible then p_smi=p_smi||jsonb_build_object(actor_id,coalesce((a.state->>'smi')::numeric,0)); end if;
  end loop;
  perform public.roll_prepared_adventure_opening_initiative(fight,p_smi);
  return fight;
end $$;

create function private.advance_summons(c uuid, steps integer) returns void language plpgsql set search_path='' as $$
declare b private.adventure_summons;
begin
 for b in select * from private.adventure_summons where campaign=c and fighting is null and remaining is not null for update loop
   if b.remaining<=steps then perform private.end_summon(b.id);
   else
     update private.adventure_summons set remaining=remaining-steps where id=b.id;
     -- Reuse the normal map signal so other viewers see the remaining time.
     update public.adventure_map_figures set player_visible=player_visible where id=b.id;
   end if;
 end loop;
end $$;
create function private.summon_hex_clock() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.round_no>0 and new.round_no>old.round_no then
   perform private.advance_summons(new.campaign_id,new.round_no-old.round_no);
 end if;
 return new;
end $$;
create trigger summon_hex_clock after update of round_no on public.adventure_hex_state
 for each row execute function private.summon_hex_clock();

create function private.owns_map_summon(fig uuid,board uuid,sess uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select from private.adventure_summons b
 join public.characters c on c.id=b.caster and c.campaign_id=b.campaign and c.owner_id=auth.uid() and not c.is_npc
 join public.campaign_members cm on cm.campaign_id=c.campaign_id and cm.user_id=c.owner_id and cm.role='player'
 join public.adventure_map_figures f on f.id=b.id and f.campaign_id=b.campaign and f.player_visible
 join public.campaign_maps m on m.id=f.map_id and m.player_visible
 join public.campaign_map_settings s on s.campaign_id=b.campaign and s.active_map_id=m.id
 where b.id=fig and b.fighting is null and f.map_id=board and f.session_id=sess
   and private.adventure_figure_discovered(board,b.campaign,f.q,f.r)
   and not exists(select from public.combat_instances i where i.campaign_id=b.campaign and i.map_id=board
      and i.session_id=sess and i.status in ('active','paused','setup')))
$$;

create function private.adventure_companions(board uuid,sess uuid,op text,params jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid; gm boolean; b private.adventure_summons; steps integer; result jsonb;
begin
 select m.campaign_id into c from public.campaign_maps m join public.game_sessions s on s.campaign_id=m.campaign_id
   where m.id=board and s.id=sess and s.status='active';
 gm=coalesce(private.is_admin() or private.is_campaign_gm(c),false);
 if auth.uid() is null or c is null or (not gm and private.is_campaign_member(c) is not true) then
   raise exception 'Spelmötet är inte tillgängligt.' using errcode='42501';
 end if;
 if op='list' then
   select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',a.name_snapshot,'caster',a.state->>'summoner_name',
     'remaining',s.remaining,'here',coalesce(f.map_id=board and f.session_id=sess,false),
     'owned',private.owns_map_summon(s.id,board,sess),'template',n.npc_key,'pose',pose.image_path)
     order by a.name_snapshot,s.id),'[]') into result
   from private.adventure_summons s join public.combatants a on a.id=s.last_actor
   join public.campaign_npcs n on n.id=a.source_id and n.campaign_id=s.campaign
   left join public.adventure_map_figures f on f.id=s.id and f.campaign_id=s.campaign
   left join lateral (select p.image_path from public.combatant_battle_poses p
      where p.combatant_type='campaign-npc' and p.combatant_id=n.id and p.pose_key='standard'
       and p.publication_status='published' and p.is_active
       and p.image_path ~ ('^hermes/battle-pose-cutout/'||p.id::text||'/[a-f0-9]{64}\.webp$') limit 1) pose on true
   where s.campaign=c and s.fighting is null and (gm or (f.session_id=sess and f.map_id=board and f.player_visible
      and exists(select from public.campaign_maps where id=board and player_visible)
      and private.adventure_figure_discovered(board,c,f.q,f.r)));
   return result;
 end if;
 if not gm then raise exception 'Endast SL.' using errcode='42501'; end if;
 if op='advance' then
   steps=(params->>'rounds')::int;
   if steps is null or steps not between 1 and 9999 then raise exception 'Ogiltigt antal SR.';end if;
   perform private.advance_summons(c,steps);
 else
   select * into strict b from private.adventure_summons where campaign=c and id=(params->>'id')::uuid and fighting is null for update;
   if op='place' then
     b.visible=coalesce((select player_visible from public.adventure_map_figures where id=b.id),b.visible);
     perform private.place_summon(b,sess,board,(params->>'q')::int,(params->>'r')::int,false);
   elsif op='dismiss' then perform private.end_summon(b.id);
   else raise exception 'Okänd handling.';end if;
 end if;
 return '{"ok":true}';
end $$;

revoke all on function private.summon_last_round(public.combatants),private.restore_adventure_summon(),
 private.place_summon(private.adventure_summons,uuid,uuid,int,int,boolean),private.end_summon(uuid),
 private.continue_adventure_summons(),private.advance_summons(uuid,int),private.summon_hex_clock(),
 private.owns_map_summon(uuid,uuid,uuid),private.adventure_companions(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.adventure_companions(uuid,uuid,text,jsonb) to authenticated;
create function public.adventure_companions(board uuid,sess uuid,op text,params jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.adventure_companions(board,sess,op,params)
$$;
revoke all on function public.adventure_companions(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.adventure_companions(uuid,uuid,text,jsonb) to authenticated;

-- Preserve the existing epoch, route, occupancy and movement-budget checks.
CREATE OR REPLACE FUNCTION public.command_adventure_hex(p_map uuid, p_session uuid, p_epoch integer, p_action text, p_values jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 m public.campaign_maps; s public.adventure_hex_state; f public.adventure_map_figures;
 pos jsonb; current_q int; current_r int; nq int; nr int; cost int; used int; dq int; dr int; straight boolean=true; trail jsonb;
begin
 select * into strict m from public.campaign_maps where id=p_map;
 if (private.is_campaign_gm(m.campaign_id) or private.is_admin()) is not true then
   if p_action is distinct from 'move' or private.owns_map_summon((p_values->>'id')::uuid,p_map,p_session) is not true
     or jsonb_array_length(p_values->'path')<>1 then
     raise exception 'Endast SL eller den som styr varelsen får flytta den.' using errcode='42501';
   end if;
   if private.adventure_figure_discovered(p_map,m.campaign_id,(p_values->'path'->0->>0)::int,(p_values->'path'->0->>1)::int) is not true
     or private.adventure_trail_visible(p_map,m.campaign_id,jsonb_build_array(p_values->'from',p_values->'path'->0)) is not true then
     raise exception 'Välj en synlig grannhex.';
   end if;
 end if;
 perform 1 from public.game_sessions where id=p_session and campaign_id=m.campaign_id and status='active' for share;
 if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
 insert into public.adventure_hex_state(campaign_id,map_id,session_id) values(m.campaign_id,p_map,p_session) on conflict do nothing;
 select * into strict s from public.adventure_hex_state where map_id=p_map and session_id=p_session for update;
 if s.epoch is distinct from p_epoch then raise exception 'Kartläget har ändrats. Välj igen.'; end if;
 if p_action='pause' and s.round_no>0 then
   update public.adventure_hex_state set paused_round=round_no,round_no=0,epoch=epoch+1
    where map_id=p_map and session_id=p_session;
 elsif p_action='begin' and s.paused_round>0 then
   update public.adventure_hex_state set round_no=paused_round,paused_round=0,epoch=epoch+1
    where map_id=p_map and session_id=p_session;
 elsif (p_action='begin' and s.round_no=0) or (p_action in ('round','end') and s.round_no>0) then
   update public.adventure_hex_state set round_no=case when p_action='end' then 0 else round_no+1 end,
    spent='{}',epoch=epoch+1 where map_id=p_map and session_id=p_session;
 elsif p_action='setting' then
   if not ((p_values->>'key'='grid' and p_values->>'value' in ('auto','always','hidden')) or
     (p_values->>'key' in ('actors','path') and jsonb_typeof(p_values->'value')='boolean') or
     (p_values->>'key' in ('glow','motion','opacity') and jsonb_typeof(p_values->'value')='number' and
       (p_values->>'value') ~ '^(100|[1-9]?[0-9])$')) is true then raise exception 'Ogiltigt visningsval.'; end if;
   update public.adventure_hex_state set prefs=prefs||jsonb_build_object(p_values->>'key',p_values->'value'),
     epoch=epoch+1 where map_id=p_map and session_id=p_session;
 elsif p_action='disposition' then
   select * into strict f from public.adventure_map_figures where id=(p_values->>'id')::uuid and map_id=p_map and session_id=p_session;
   if f.character_id is not null or coalesce(p_values->>'tone','') not in ('sapphire','amber','ruby','unknown') then raise exception 'Ogiltig tillhörighet.'; end if;
   update public.adventure_hex_state set dispositions=dispositions||jsonb_build_object(f.id::text,p_values->>'tone')
    where map_id=p_map and session_id=p_session;
 elsif p_action='move' then
   select * into strict f from public.adventure_map_figures where id=(p_values->>'id')::uuid and map_id=p_map and session_id=p_session for update;
   if f.q is distinct from (p_values->'from'->>0)::int or f.r is distinct from (p_values->'from'->>1)::int then
     raise exception 'Figuren har flyttats. Välj igen.'; end if;
   cost=jsonb_array_length(p_values->'path');
   if cost is null or cost<1 then raise exception 'Färdvägen saknas.'; end if;
   used=coalesce((s.spent->>f.id::text)::int,0);
   if s.round_no>0 and used+cost>private.adventure_move_max(f) then raise exception 'Förflyttningen överstiger rundans budget.'; end if;
   current_q=f.q;current_r=f.r;
   for pos in select value from jsonb_array_elements(p_values->'path') loop
     nq=(pos->>0)::integer;nr=(pos->>1)::integer;
     if nq is null or nr is null or greatest(abs(nq-current_q),abs(nr-current_r),abs(nq-current_q+nr-current_r))<>1 then
       raise exception 'Färdvägen måste följa angränsande hexagoner.'; end if;
     if exists(select from public.adventure_map_figures o where o.session_id=p_session and o.map_id=p_map and o.q=nq and o.r=nr and o.id<>f.id)
       then raise exception 'Färdvägen är upptagen.'; end if;
     if dq is null then dq=nq-current_q;dr=nr-current_r;
     elsif dq<>nq-current_q or dr<>nr-current_r then straight=false; end if;
     current_q=nq;current_r=nr;
   end loop;
   perform private.adventure_check_path(m,f,p_values->'path');
   perform set_config('alea.hex_move_object',f.id::text,true);
   update public.adventure_map_figures set q=current_q,r=current_r where id=f.id;
   perform set_config('alea.hex_move_object','',true);
   trail=jsonb_build_array(jsonb_build_array(f.q,f.r))||(p_values->'path');
   update public.adventure_hex_state set
      spent=case when s.round_no>0 then spent||jsonb_build_object(f.id::text,used+cost) else spent end,
      trails=(trails-f.id::text)||case when straight and f.player_visible and private.adventure_trail_visible(p_map,m.campaign_id,trail)
        then jsonb_build_object(f.id::text,jsonb_build_object('until',now()+interval '8 seconds','cells',trail)) else '{}'::jsonb end
    where map_id=p_map and session_id=p_session;
   if f.character_id is not null then
     perform private.chronicle_walk(m.campaign_id,p_session,null,p_map,null,null,f.character_id,cost,
       case when p_values->>'request_id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
         then p_values->>'request_id' end);
   end if;
   return jsonb_build_array(jsonb_build_object('id',f.id));
 else raise exception 'Kommandot passar inte aktuellt kartläge.'; end if;
 return public.read_adventure_hex(p_map,p_session,true);
end $function$;
notify pgrst,'reload schema';
