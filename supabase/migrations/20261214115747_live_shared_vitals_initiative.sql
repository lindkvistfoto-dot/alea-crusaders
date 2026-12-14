-- Supabase CLI can execute individual statements without an explicit BEGIN.
-- Keep the locks, schema changes and cutover in one atomic statement.
do $install$
begin
-- characters.data.live is authoritative for a sheet-backed individual.
-- Open combat rows are transactionally maintained projections for the existing
-- board, conditional damage writes and undo. Closed rows are historical.
lock table public.combat_instances, public.combatants, public.characters in share row exclusive mode;

-- Preserve the exact pre-install values for the one-time reconciliation.
create table private.vital_cutover (
 character_id uuid primary key, campaign_id uuid not null, fight uuid not null,
 previous_live jsonb, combat_values jsonb not null, captured_at timestamptz not null default now()
);
revoke all on private.vital_cutover from public,anon,authenticated;

create function private.vital_fields(v jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('KP',v->'KP','PSY',v->'PSY','KPmax',v->'KPmax','PSYmax',v->'PSYmax'))
$$;
revoke all on function private.vital_fields(jsonb) from public,anon,authenticated;

-- Only an invalidation, never an entire character sheet, travels over Realtime.
create table public.character_vital_signals (
 character_id uuid primary key references public.characters(id) on delete cascade,
 campaign_id uuid not null, revision bigint not null
);
create index character_vital_signals_campaign on public.character_vital_signals(campaign_id);
alter table public.character_vital_signals enable row level security;
revoke all on public.character_vital_signals from public,anon,authenticated;
grant select on public.character_vital_signals to authenticated;
create policy read_visible_vital_signals on public.character_vital_signals for select to authenticated
 using (exists(select from public.characters c where c.id=character_id and c.campaign_id=character_vital_signals.campaign_id));
alter publication supabase_realtime add table public.character_vital_signals;

-- Invoker context distinguishes direct PostgREST sheet saves from trusted
-- server operations (rest, checkpoint restore). Never accept a client revision
-- as the next revision or let an old whole-sheet save undo newer combat damage.
create function private.guard_vital_revision() returns trigger
language plpgsql set search_path='' as $$
declare prev jsonb:='{}'; v jsonb:=new.data->'live'; rev bigint:=0; k text; changed boolean:=false;
begin
 if tg_op='UPDATE' then
  prev:=old.data->'live';
  if v is not distinct from prev then return new; end if;
  rev:=coalesce((prev->>'vitalRevision')::bigint,0);
  if current_user in ('authenticated','anon') and coalesce(v->>'vitalRevision','0')<>rev::text then
   raise exception 'ALEA_VITAL_CONFLICT – KP eller PSY har ändrats. Läs in de aktuella värdena.' using errcode='40001';
  end if;
 end if;
 if jsonb_typeof(v) is distinct from 'object' then
  if rev>0 then raise exception 'Rollpersonens aktuella värden saknas.'; end if;
  return new;
 end if;
 foreach k in array array['KP','PSY','KPmax','PSYmax'] loop
  if v->k is distinct from prev->k then
   changed:=true;
   if v->>k is not null and v->>k !~ '^[0-9]{1,9}$' then raise exception 'Ogiltigt värde för %.',k; end if;
  end if;
 end loop;
 new.data:=jsonb_set(new.data,'{live,vitalRevision}',to_jsonb(rev+changed::int));
 return new;
end $$;
revoke all on function private.guard_vital_revision() from public,anon,authenticated;
create trigger guard_vital_revision before insert or update of data on public.characters
 for each row execute function private.guard_vital_revision();

create function private.project_character_vitals() returns trigger
language plpgsql security definer set search_path='' as $$
declare v jsonb:=new.data->'live';
begin
 if tg_op='UPDATE' and new.campaign_id=old.campaign_id and
    v->'vitalRevision' is not distinct from old.data#>'{live,vitalRevision}' then return null; end if;
 insert into public.character_vital_signals(character_id,campaign_id,revision)
 values(new.id,new.campaign_id,coalesce((v->>'vitalRevision')::bigint,0))
 on conflict(character_id) do update set campaign_id=excluded.campaign_id,revision=excluded.revision;
 update public.combatants a set current_kp=(v->>'KP')::int,current_psy=(v->>'PSY')::int,
   max_kp=(v->>'KPmax')::int,max_psy=(v->>'PSYmax')::int
 from public.combat_instances i where i.id=a.combat_id and i.campaign_id=new.campaign_id
   and i.status in ('setup','active','paused') and a.campaign_id=new.campaign_id
   and a.source_type='character' and a.source_id=new.id
   and (a.current_kp,a.current_psy,a.max_kp,a.max_psy) is distinct from
       ((v->>'KP')::int,(v->>'PSY')::int,(v->>'KPmax')::int,(v->>'PSYmax')::int);
 return null;
end $$;
revoke all on function private.project_character_vitals() from public,anon,authenticated;
create trigger project_character_vitals after insert or update of data,campaign_id on public.characters
 for each row execute function private.project_character_vitals();

-- A newly opened encounter reads the sheet while holding the row lock. A
-- previously uninitialised sheet can receive its missing starting values once.
create function private.bind_character_vitals() returns trigger
language plpgsql security definer set search_path='' as $$
declare v jsonb; bind boolean;
begin
 if tg_op='UPDATE' and (new.current_kp,new.current_psy,new.max_kp,new.max_psy)
    is distinct from (old.current_kp,old.current_psy,old.max_kp,old.max_psy) then
  perform 1 from public.combat_instances where id=old.combat_id and status<>'completed' for share;
  if not found then raise exception 'Striden är redan avslutad.'; end if;
 end if;
 if new.source_type<>'character' then return new; end if;
 if not exists(select from public.combat_instances i where i.id=new.combat_id and i.campaign_id=new.campaign_id
    and i.status in ('setup','active','paused')) then return new; end if;
 bind:=tg_op='INSERT' or (old.source_id,old.source_type,old.campaign_id,old.combat_id)
                     is distinct from (new.source_id,new.source_type,new.campaign_id,new.combat_id);
 if bind then
  select data->'live' into strict v from public.characters
   where id=new.source_id and campaign_id=new.campaign_id for update;
  new.current_kp:=coalesce((v->>'KP')::int,new.current_kp);
  new.current_psy:=coalesce((v->>'PSY')::int,new.current_psy);
  new.max_kp:=coalesce((v->>'KPmax')::int,new.max_kp);
  new.max_psy:=coalesce((v->>'PSYmax')::int,new.max_psy);
 end if;
 if new.status<>'removed' and (bind or new.current_kp is distinct from old.current_kp) then
  if new.current_kp=0 then new.status:='dead';
  elsif new.current_kp>0 and new.status='dead' and old.current_kp=0 then new.status:='active';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.bind_character_vitals() from public,anon,authenticated;
create trigger bind_character_vitals before insert or update of source_type,source_id,campaign_id,combat_id,current_kp,current_psy,max_kp,max_psy
 on public.combatants for each row execute function private.bind_character_vitals();

-- Existing combat actions already condition their writes on the previous KP
-- or PSY. Persist their result in the same transaction. Equality stops the
-- reverse projection, including during undo and changes from the sheet.
create function private.write_character_vitals() returns trigger
language plpgsql security definer set search_path='' as $$
declare v jsonb; wanted jsonb;
begin
 if new.source_type<>'character' then return null; end if;
 if not exists(select from public.combat_instances i where i.id=new.combat_id and i.campaign_id=new.campaign_id
     and i.status in ('setup','active','paused') for share) then return null; end if;
 select data->'live' into strict v from public.characters where id=new.source_id and campaign_id=new.campaign_id for update nowait;
 wanted:=jsonb_strip_nulls(jsonb_build_object('KP',new.current_kp,'PSY',new.current_psy,'KPmax',new.max_kp,'PSYmax',new.max_psy));
 if ((v->>'KP')::int,(v->>'PSY')::int,(v->>'KPmax')::int,(v->>'PSYmax')::int)
     is distinct from (new.current_kp,new.current_psy,new.max_kp,new.max_psy) then
  update public.characters set data=jsonb_set(data,'{live}',
   (coalesce(nullif(v,'null'::jsonb),'{}'::jsonb)-array['KP','PSY','KPmax','PSYmax'])||wanted)
   where id=new.source_id and campaign_id=new.campaign_id;
 end if;
 return null;
exception when lock_not_available then
 raise exception 'Rollpersonen ändras samtidigt. Läs in aktuella värden och försök igen.' using errcode='40001';
end $$;
revoke all on function private.write_character_vitals() from public,anon,authenticated;
create trigger write_character_vitals after insert or update of source_type,source_id,campaign_id,combat_id,current_kp,current_psy,max_kp,max_psy
 on public.combatants for each row execute function private.write_character_vitals();

-- The existing health signal already covers KP, status and visibility.
-- Invalidate the same restricted player view for PSY or maximum-only changes.
create trigger adventure_live_other_vitals after update on public.combatants
 for each row when (new.visible_to_players and old.visible_to_players
  and old.current_kp is not distinct from new.current_kp and old.status is not distinct from new.status
  and (old.current_psy,old.max_kp,old.max_psy) is distinct from (new.current_psy,new.max_kp,new.max_psy))
 execute function private.adventure_board_changed();

-- During installation keep ongoing damage and spent PSY. Never import an
-- archived fight. A setup inherits the sheet, as it does on a fresh insert.
insert into private.vital_cutover(character_id,campaign_id,fight,previous_live,combat_values)
 select c.id,c.campaign_id,i.id,c.data->'live',
   jsonb_strip_nulls(jsonb_build_object('KP',a.current_kp,'PSY',a.current_psy,'KPmax',a.max_kp,'PSYmax',a.max_psy))
 from public.characters c join public.combatants a on a.source_id=c.id and a.source_type='character' and a.campaign_id=c.campaign_id
 join public.combat_instances i on i.id=a.combat_id and i.campaign_id=c.campaign_id
 where i.status in ('active','paused') and a.status<>'removed';
update public.characters c set data=jsonb_set(c.data,'{live}',coalesce(nullif(b.previous_live,'null'::jsonb),'{}'::jsonb)||b.combat_values)
 from private.vital_cutover b where c.id=b.character_id and c.campaign_id=b.campaign_id
 and private.vital_fields(b.previous_live) is distinct from (private.vital_fields(b.previous_live)||b.combat_values);
update public.combatants a set current_kp=(c.data#>>'{live,KP}')::int,current_psy=(c.data#>>'{live,PSY}')::int,
 max_kp=(c.data#>>'{live,KPmax}')::int,max_psy=(c.data#>>'{live,PSYmax}')::int
 from public.characters c,public.combat_instances i where i.id=a.combat_id and i.campaign_id=c.campaign_id
 and i.status in ('setup','active','paused') and a.campaign_id=c.campaign_id and a.source_type='character' and a.source_id=c.id
 and (a.current_kp,a.current_psy,a.max_kp,a.max_psy) is distinct from
 ((c.data#>>'{live,KP}')::int,(c.data#>>'{live,PSY}')::int,(c.data#>>'{live,KPmax}')::int,(c.data#>>'{live,PSYmax}')::int);

-- A placed NPC or monster has a stable figure id. Its latest combat row
-- owns its values. Two figures sharing one template never share injuries.
-- Summoned creatures already have their own lifetime and last_actor binding.
create table private.figure_vital_owner (
 campaign uuid not null, figure uuid not null, actor uuid not null references public.combatants(id) on delete cascade,
 primary key(campaign,figure)
);
create index figure_vital_owner_actor on private.figure_vital_owner(actor);
revoke all on private.figure_vital_owner from public,anon,authenticated;
insert into private.figure_vital_owner
 select a.campaign_id,a.source_instance_key::uuid,a.id from public.combatants a
 join public.combat_instances i on i.id=a.combat_id and i.campaign_id=a.campaign_id
 where i.status in ('active','paused') and i.settings->>'origin'='adventure'
   and a.source_type in ('npc','monster') and a.source_instance_key ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   and not (a.state?'summoning_action_id');

create function private.bind_figure_vitals() returns trigger
language plpgsql security definer set search_path='' as $$
declare fig uuid; prior public.combatants;
begin
 if new.source_type not in ('npc','monster') or new.state?'summoning_action_id' or
    coalesce(new.source_instance_key,'') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return new; end if;
 perform 1 from public.combat_instances
  where id=new.combat_id and campaign_id=new.campaign_id and settings->>'origin'='adventure'
    and status in ('setup','active','paused');
 if not found then return new; end if;
 fig:=new.source_instance_key::uuid;
 if tg_when='AFTER' then
  insert into private.figure_vital_owner values(new.campaign_id,fig,new.id)
   on conflict(campaign,figure) do update set actor=excluded.actor;
  return null;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.campaign_id::text||fig::text,0));
 select a.* into prior from private.figure_vital_owner o join public.combatants a on a.id=o.actor
  where o.campaign=new.campaign_id and o.figure=fig and a.campaign_id=o.campaign for update of o,a;
 if not found then return new; end if;
 if exists(select from public.combat_instances where id=prior.combat_id and status<>'completed') then
  raise exception 'Figuren deltar redan i en strid.';
 end if;
 if (prior.source_type,prior.source_id) is distinct from (new.source_type,new.source_id) then return new; end if;
 new.current_kp:=prior.current_kp; new.max_kp:=prior.max_kp;
 new.current_psy:=prior.current_psy; new.max_psy:=prior.max_psy;
 if prior.current_kp=0 or prior.status='dead' then new.status:='dead'; end if;
 return new;
end $$;
revoke all on function private.bind_figure_vitals() from public,anon,authenticated;
-- The existing restore_adventure_summon trigger must resolve the bond first.
create trigger zz_read_figure_vitals before insert on public.combatants
 for each row execute function private.bind_figure_vitals();
create trigger remember_figure_vitals after insert on public.combatants
 for each row execute function private.bind_figure_vitals();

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
  -- Insert hooks restore authoritative vitals and can mark a visible actor dead.
  -- Drop only confirmed ineligible actors of this fight. Keep the existing
  -- verifier for missing/unknown IDs, invalid SMI, permissions and empty starts.
  if jsonb_typeof(p_smi)='object' then
    p_smi:=p_smi-array(
      select id::text from public.combatants
       where combat_id=fight and campaign_id=p_campaign
         and (visible_to_players is not true or state->'in_reserve'='true'::jsonb
              or status in ('removed','dead') or q is null or r is null)
    );
  end if;
  perform public.roll_prepared_adventure_opening_initiative(fight,p_smi);
  return fight;
end $$;

end $install$;
