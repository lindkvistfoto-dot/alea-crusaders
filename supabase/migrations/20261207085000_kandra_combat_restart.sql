-- Only the installed DEV test campaign may take and restore checkpoints.
-- The operator-side Kandra assertion also verifies the physical database.
create function private.kandra_combat_restart_enabled(p_campaign uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if p_campaign is distinct from '573a14eb-6ffe-4060-967f-f55354ce0495'::uuid
    or to_regprocedure('kandra.assert_dev(uuid)') is null then return false; end if;
  begin
    execute 'select kandra.assert_dev($1)' using p_campaign;
  exception when insufficient_privilege then return false;
  end;
  return true;
end $$;

create table private.kandra_combat_checkpoints(
  combat_id uuid primary key references public.combat_instances(id) on delete cascade,
  actors jsonb not null,
  resources jsonb not null,
  hexes jsonb not null,
  settings jsonb not null
);
create table private.kandra_combat_replacements(
  old_combat_id uuid primary key references public.combat_instances(id) on delete cascade,
  new_combat_id uuid references public.combat_instances(id) on delete set null
);
alter table private.kandra_combat_checkpoints enable row level security;
alter table private.kandra_combat_replacements enable row level security;
revoke all on private.kandra_combat_checkpoints,private.kandra_combat_replacements from public,anon,authenticated;

-- Only mutable charges are restored on items that still have the same IDs.
-- Do not revert unrelated equipment edits, notes or earned experience.
create function private.kandra_restore_item_charges(items jsonb,saved_items jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select case when jsonb_typeof(items)<>'array' then items else coalesce((
    select jsonb_agg(case when jsonb_typeof(cur.item->'magicPowers')='array'
      and original.item is not null then
      jsonb_set(cur.item,'{magicPowers}',coalesce((
        select jsonb_agg(case when baseline.power is null then live.power else
          (live.power-array['last_used_day','uses_today','manual_locked','charges_remaining','battery_loaded'])
          || coalesce((select jsonb_object_agg(key,value) from jsonb_each(baseline.power)
             where key in ('last_used_day','uses_today','manual_locked','charges_remaining','battery_loaded')),'{}'::jsonb)
          end order by live.ordinal)
        from jsonb_array_elements(cur.item->'magicPowers') with ordinality as live(power,ordinal)
        left join lateral (select p as power from jsonb_array_elements(
          case when jsonb_typeof(original.item->'magicPowers')='array' then original.item->'magicPowers' else '[]'::jsonb end) p
          where p->>'id'=live.power->>'id' and p->>'property_key' is not distinct from live.power->>'property_key' limit 1) baseline on true
      ),'[]'::jsonb),false) else cur.item end order by cur.ordinal)
    from jsonb_array_elements(items) with ordinality as cur(item,ordinal)
    left join lateral (select i as item from jsonb_array_elements(
      case when jsonb_typeof(saved_items)='array' then saved_items else '[]'::jsonb end) i
      where i->>'equipId'=cur.item->>'equipId' limit 1) original on true
  ),'[]'::jsonb) end;
$$;

create function private.capture_kandra_combat_checkpoint() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.active_actor_id is not null or new.active_actor_id is null or new.round_number<>1
    or new.started_at is distinct from transaction_timestamp()
    or new.status<>'active' or new.settings->>'origin' is distinct from 'adventure'
    or not private.kandra_combat_restart_enabled(new.campaign_id)
    or exists(select from private.kandra_combat_checkpoints where combat_id=new.id) then return null; end if;
  insert into private.kandra_combat_checkpoints
  select new.id,
    (select jsonb_agg(to_jsonb(a) order by a.sort_order,a.id)
       from public.combatants a where a.combat_id=new.id and a.campaign_id=new.campaign_id),
    coalesce((select jsonb_object_agg(c.id,jsonb_build_object('live',coalesce(
       (select jsonb_object_agg(key,value) from jsonb_each(coalesce(nullif(c.data->'live','null'::jsonb),'{}'::jsonb))
        where key in ('KP','PSY','heroPoints')),'{}'::jsonb))
       ||coalesce((select jsonb_object_agg(g.key,g.value) from jsonb_each(c.data) g
         where g.key in ('weapons','armor','shields','equipment','artifacts')),'{}'::jsonb)
       ||case when c.data?'projectiles' then jsonb_build_object('projectiles',c.data->'projectiles') else '{}'::jsonb end)
       from public.characters c where c.campaign_id=new.campaign_id
       and exists(select from public.combatants a where a.combat_id=new.id and a.source_type='character' and a.source_id=c.id)), '{}'::jsonb),
    coalesce((select jsonb_agg(to_jsonb(h)) from public.combat_hexes h where h.combat_id=new.id),'[]'::jsonb),
    new.settings - 'opening_initiative'
  on conflict(combat_id) do nothing;
  return null;
end $$;
create trigger capture_kandra_combat_checkpoint after update of active_actor_id on public.combat_instances
  for each row execute function private.capture_kandra_combat_checkpoint();

create function public.can_restart_kandra_encounter(p_encounter uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.combat_instances i join private.kandra_combat_checkpoints c on c.combat_id=i.id
    where i.id=p_encounter and i.status='active' and auth.uid() is not null
      and (private.is_campaign_gm(i.campaign_id) or private.is_admin()) is true
      and private.kandra_combat_restart_enabled(i.campaign_id));
$$;

create function public.restart_kandra_encounter(p_encounter uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare fight public.combat_instances; saved private.kandra_combat_checkpoints;
        replacement uuid; a public.combatants; f public.adventure_map_figures;
        ch record; next_data jsonb; item_group text;
begin
  select * into fight from public.combat_instances where id=p_encounter;
  if not found or auth.uid() is null or not private.kandra_combat_restart_enabled(fight.campaign_id)
    or (private.is_campaign_gm(fight.campaign_id) or private.is_admin()) is not true then
    raise exception 'Endast SL i DEV-testkampanjen kan starta om.' using errcode='42501';
  end if;
  perform 1 from public.campaign_maps where id=fight.map_id and campaign_id=fight.campaign_id for share;
  perform 1 from public.game_sessions where id=fight.session_id and campaign_id=fight.campaign_id and status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
  perform 1 from public.campaign_map_settings where campaign_id=fight.campaign_id and active_map_id=fight.map_id for share;
  if not found then raise exception 'Gör stridens karta aktuell före omstart.'; end if;
  perform private.lock_adventure_encounter_slot(fight.session_id);
  select * into strict fight from public.combat_instances where id=p_encounter for update;
  select new_combat_id into replacement from private.kandra_combat_replacements where old_combat_id=p_encounter;
  if replacement is not null then return replacement; end if;
  select * into saved from private.kandra_combat_checkpoints where combat_id=p_encounter;
  if not found or fight.status<>'active' or fight.settings->>'origin' is distinct from 'adventure' then
    raise exception 'Striden saknar ett tillgängligt startläge. Börja med en ny teststrid.';
  end if;
  perform 1 from public.combatants where combat_id=fight.id order by id for update;
  perform 1 from public.characters c where c.campaign_id=fight.campaign_id and saved.resources?c.id::text order by c.id for update;
  if (select count(*) from public.characters c where c.campaign_id=fight.campaign_id and saved.resources?c.id::text)
    <> (select count(*) from jsonb_object_keys(saved.resources)) then
    raise exception 'En rollfigur från startläget saknas.';
  end if;
  -- New actors may have spent shared ammunition. Don't silently leave those
  -- resources unrestored, or pull figures back from a different map.
  if exists(select from public.combatants added where added.combat_id=fight.id and added.source_type='character'
      and not (saved.resources?added.source_id::text)) then
    raise exception 'En ny rollfigur har tillkommit och saknar sparade startvärden.';
  end if;
  if coalesce(saved.settings->>'position_scope','overview')<>'battle' then
    for a in select * from jsonb_populate_recordset(null::public.combatants,saved.actors) loop
      -- Summons do not have a pre-fight map marker.
      if nullif(a.source_instance_key,'') is null then continue; end if;
      select * into f from public.adventure_map_figures where id::text=a.source_instance_key
        and campaign_id=fight.campaign_id and map_id=fight.map_id and session_id=fight.session_id for update;
      if not found then raise exception 'En figur har flyttats till en annan karta eller tagits bort.'; end if;
      perform set_config('alea.hex_move_object',f.id::text,true);
      update public.adventure_map_figures set q=a.q,r=a.r,player_visible=a.visible_to_players where id=f.id;
      perform set_config('alea.hex_move_object','',true);
    end loop;
  end if;
  for ch in select c.id,c.data,saved.resources->c.id::text as snapshot from public.characters c
    where c.campaign_id=fight.campaign_id and saved.resources?c.id::text loop
    next_data:=jsonb_set(ch.data,'{live}',(coalesce(nullif(ch.data->'live','null'::jsonb),'{}'::jsonb)
                 - array['KP','PSY','heroPoints']) || (ch.snapshot->'live'),true);
    next_data:=case when ch.snapshot?'projectiles' then jsonb_set(next_data,'{projectiles}',ch.snapshot->'projectiles',true)
      else next_data-'projectiles' end;
    foreach item_group in array array['weapons','armor','shields','equipment','artifacts'] loop
      if jsonb_typeof(next_data->item_group)='array' and ch.snapshot?item_group then
        next_data:=jsonb_set(next_data,array[item_group],
          private.kandra_restore_item_charges(next_data->item_group,ch.snapshot->item_group),false);
      end if;
    end loop;
    update public.characters set data=next_data,updated_at=now() where id=ch.id and data is distinct from next_data;
  end loop;

  replacement:=gen_random_uuid();
  update public.combat_instances set status='completed',completed_at=now(),updated_at=now()
    where id=p_encounter;
  insert into public.combat_instances(id,campaign_id,session_id,map_id,event_id,name,status,round_number,phase,initiative,settings,started_by,started_at)
  values(replacement,fight.campaign_id,fight.session_id,fight.map_id,fight.event_id,fight.name,'active',1,'initiative',
    '{"formula":"SMI+1T10","status":"pending","rolled_at":null,"order":[],"results":[]}'::jsonb,
    saved.settings||'{"opening_initiative":true,"kandra_retry":true}'::jsonb,auth.uid(),now());
  insert into private.kandra_combat_replacements values(p_encounter,replacement);
  insert into private.kandra_combat_checkpoints values(replacement,saved.actors,saved.resources,saved.hexes,saved.settings);
  insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,name_snapshot,side,controller_user_id,
      q,r,flying,visible_to_players,current_kp,max_kp,current_psy,max_psy,movement_max,movement_remaining,status,state,sort_order)
    select gen_random_uuid(),replacement,fight.campaign_id,p.source_type,p.source_id,p.source_instance_key,p.name_snapshot,
      p.side,p.controller_user_id,p.q,p.r,p.flying,p.visible_to_players,p.current_kp,p.max_kp,p.current_psy,p.max_psy,
      p.movement_max,p.movement_remaining,p.status,p.state-array['initiative_rank','initiative_roll','initiative_total'],p.sort_order
    from jsonb_populate_recordset(null::public.combatants,saved.actors) p order by p.sort_order,p.id;
  insert into public.combat_hexes(combat_id,campaign_id,q,r,movement_mode,sight_mode,movement_cost,notes)
    select replacement,fight.campaign_id,h.q,h.r,h.movement_mode,h.sight_mode,h.movement_cost,h.notes
    from jsonb_populate_recordset(null::public.combat_hexes,saved.hexes) h;
  return replacement;
end $$;

-- Existing actions remain readable; later submissions pinned to the replaced
-- attempt cannot change old combatants or charge their ammunition again.
create function private.reject_replaced_kandra_combat_write() returns trigger
language plpgsql security definer set search_path='' as $$
declare parent_id uuid:=case when tg_op='DELETE' then old.combat_id else new.combat_id end;
begin
  if exists(select from private.kandra_combat_checkpoints where combat_id=parent_id) then
    perform 1 from public.combat_instances where id=parent_id for share;
    if exists(select from private.kandra_combat_replacements where old_combat_id=parent_id) then
      raise exception 'Det här testförsöket har ersatts. Ladda om striden.';
    end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
create trigger reject_replaced_kandra_combatant_write before insert or update on public.combatants
  for each row execute function private.reject_replaced_kandra_combat_write();
create trigger reject_replaced_kandra_action_write before insert or update on public.combat_actions
  for each row execute function private.reject_replaced_kandra_combat_write();
create trigger reject_replaced_kandra_ammo_write before insert or update on public.combat_ammunition_spends
  for each row execute function private.reject_replaced_kandra_combat_write();
create trigger reject_replaced_kandra_log_write before insert or update on public.combat_log
  for each row execute function private.reject_replaced_kandra_combat_write();
create trigger reject_replaced_kandra_effect_write before insert or update on public.combatant_effects
  for each row execute function private.reject_replaced_kandra_combat_write();

create function private.keep_replaced_kandra_combat_closed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.status='completed' and new.status<>'completed' and exists(
    select from private.kandra_combat_replacements where old_combat_id=old.id) then
    raise exception 'Det här testförsöket har ersatts. Ladda om striden.';
  end if;
  return new;
end $$;
create trigger keep_replaced_kandra_combat_closed before update of status on public.combat_instances
  for each row execute function private.keep_replaced_kandra_combat_closed();

create function private.is_replaced_kandra_combat(p_encounter uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from private.kandra_combat_replacements where old_combat_id=p_encounter);
$$;
create or replace view public.chronicle_effective_events with (security_invoker = true) as
select fact.*
from public.chronicle_events fact
where fact.corrects_event_id is null
  and not private.is_replaced_kandra_combat(fact.combat_id)
  and not exists (
    select 1 from public.chronicle_events correction
    where correction.corrects_event_id = coalesce(fact.source_event_id, fact.id)
  );

revoke all on function private.kandra_combat_restart_enabled(uuid),private.capture_kandra_combat_checkpoint(),
  private.reject_replaced_kandra_combat_write(),private.keep_replaced_kandra_combat_closed(),private.kandra_restore_item_charges(jsonb,jsonb),private.is_replaced_kandra_combat(uuid) from public,anon,authenticated;
grant execute on function private.is_replaced_kandra_combat(uuid) to authenticated;
grant select on public.chronicle_effective_events to authenticated;
revoke all on function public.restart_kandra_encounter(uuid),public.can_restart_kandra_encounter(uuid) from public,anon,authenticated;
grant execute on function public.restart_kandra_encounter(uuid),public.can_restart_kandra_encounter(uuid) to authenticated;

-- The same authoritative initiative workflow also handles a restarted overview fight.
create or replace function public.roll_prepared_adventure_opening_initiative(p_encounter uuid,p_smi jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare fight public.combat_instances; result jsonb; ordered jsonb; receipt jsonb;
        eligible_count integer; loaded_count integer; effective_smi numeric;
begin
  select * into fight from public.combat_instances where id=p_encounter for update;
  if not found or auth.uid() is null
    or (private.is_campaign_gm(fight.campaign_id) or private.is_admin()) is not true then
    raise exception 'Endast SL kan slå initiativ.' using errcode='42501';
  end if;
  if (fight.settings->>'position_scope' is distinct from 'battle' and not exists(
      select from private.kandra_combat_replacements where new_combat_id=p_encounter))
    or fight.settings->>'origin' is distinct from 'adventure'
    or fight.settings->'opening_initiative' is distinct from 'true'::jsonb
    or fight.status<>'active' or fight.round_number<>1 then
    raise exception 'Striden väntar inte på första initiativslaget.';
  end if;
  if fight.phase='movement' and fight.initiative->>'status'='resolved' then return fight.initiative; end if;
  if fight.phase<>'initiative' or fight.initiative->>'status' is distinct from 'pending'
    or fight.active_actor_id is not null then raise exception 'Striden väntar inte på initiativ.'; end if;
  perform 1 from public.game_sessions where id=fight.session_id and campaign_id=fight.campaign_id and status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
  perform 1 from public.combatants where combat_id=p_encounter and campaign_id=fight.campaign_id order by id for update;
  select count(*) into eligible_count from public.combatants
    where combat_id=p_encounter and campaign_id=fight.campaign_id and visible_to_players
      and coalesce(state->'in_reserve','false'::jsonb)<>'true'::jsonb and status not in ('removed','dead') and q is not null and r is not null;
  if eligible_count=0 or jsonb_typeof(p_smi) is distinct from 'object' then
    raise exception 'Minst en synlig kombattant behövs för initiativ.';
  end if;
  select count(*) into loaded_count from jsonb_each(p_smi);
  if loaded_count<>eligible_count then raise exception 'Läs om striden. Deltagarna har ändrats.'; end if;
  for result in select jsonb_build_object('id',id,'smi',p_smi->id::text)
    from public.combatants where combat_id=p_encounter and campaign_id=fight.campaign_id
      and visible_to_players and coalesce(state->'in_reserve','false'::jsonb)<>'true'::jsonb and status not in ('removed','dead') and q is not null and r is not null
  loop
    if jsonb_typeof(result->'smi') is distinct from 'number' then raise exception 'Läs om striden. Deltagarna har ändrats.'; end if;
    effective_smi:=(result->>'smi')::numeric;
    if effective_smi<0 or effective_smi>10000 then raise exception 'Ogiltigt initiativvärde.'; end if;
  end loop;
  with dice as materialized (
    select id, name_snapshot as name, (p_smi->>id::text)::numeric as smi,
      (floor(random()*10)+1)::integer as die, sort_order
    from public.combatants where combat_id=p_encounter and campaign_id=fight.campaign_id
      and visible_to_players and coalesce(state->'in_reserve','false'::jsonb)<>'true'::jsonb and status not in ('removed','dead') and q is not null and r is not null
  ), ranked as (
    select id as combatant_id,name,smi,die,smi+die as total,
      row_number() over(order by smi+die desc,smi desc,sort_order,name,id) as rank
    from dice
  )
  select jsonb_agg(to_jsonb(ranked) order by rank),jsonb_agg(combatant_id order by rank)
    into result,ordered from ranked;
  receipt:=jsonb_build_object('formula','SMI+1T10','status','resolved','rolled_at',now(),'order',ordered,'results',result);
  update public.combatants a set sort_order=(roll_row.value->>'rank')::integer-1,
    state=coalesce(a.state,'{}'::jsonb)||jsonb_build_object('initiative_rank',roll_row.value->'rank','initiative_roll',roll_row.value->'die','initiative_total',roll_row.value->'total')
    from jsonb_array_elements(result) as roll_row(value)
    where a.id=(roll_row.value->>'combatant_id')::uuid and a.combat_id=p_encounter;
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
    select p_encounter,fight.campaign_id,1,'initiative',(roll_row.value->>'combatant_id')::uuid,'initiative',
      '#'||(roll_row.value->>'rank')||' '||(roll_row.value->>'name')||' · SMI '||(roll_row.value->>'smi')||' + T10 '||(roll_row.value->>'die')||' = '||(roll_row.value->>'total'),
      (roll_row.value-'name'-'combatant_id')||'{"formula":"SMI+1T10"}'::jsonb,true
    from jsonb_array_elements(result) as roll_row(value);
  update public.combat_instances set active_actor_id=(ordered->>0)::uuid,phase='movement',initiative=receipt where id=p_encounter;
  return receipt;
end $$;
