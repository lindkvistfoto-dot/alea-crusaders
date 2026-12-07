-- Keep existing SL drafts intact. Revisions now belong to one map in one meeting.
alter table private.adventure_battle_preparations
  drop constraint adventure_battle_preparations_pkey,
  add column saved_at timestamptz not null default clock_timestamp(),
  add primary key (session_id,map_id);

create or replace function public.read_adventure_battle_preparation(p_campaign uuid,p_session uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan läsa stridsförberedelsen.' using errcode='42501';
  end if;
  return (select jsonb_build_object('map_id',p.map_id,'revision',p.revision,'figures',p.figures)
    from private.adventure_battle_preparations p
    join public.game_sessions s on s.id=p.session_id and s.campaign_id=p.campaign_id
    where p.campaign_id=p_campaign and p.session_id=p_session and s.status='active'
    order by p.saved_at desc,p.map_id limit 1);
end $$;

create function public.read_adventure_battle_preparation_for_map(p_campaign uuid,p_session uuid,p_map uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan läsa stridsförberedelsen.' using errcode='42501';
  end if;
  return (select jsonb_build_object('map_id',p.map_id,'revision',p.revision,'figures',p.figures)
    from private.adventure_battle_preparations p
    join public.game_sessions s on s.id=p.session_id and s.campaign_id=p.campaign_id
    where p.campaign_id=p_campaign and p.session_id=p_session and p.map_id=p_map and s.status='active');
end $$;

create function public.save_adventure_battle_preparation_for_map(
  p_campaign uuid,p_session uuid,p_map uuid,p_expected_revision integer,p_figures jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  m public.campaign_maps;
  f public.adventure_map_figures;
  a record;
  normalized jsonb := '[]'::jsonb;
  next_revision integer;
begin
  if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan ändra stridsförberedelsen.' using errcode='42501';
  end if;
  perform 1 from public.game_sessions s where s.id=p_session and s.campaign_id=p_campaign
    and s.status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt i kampanjen.'; end if;
  select * into m from public.campaign_maps where id=p_map and campaign_id=p_campaign;
  if not found then raise exception 'Stridskartan tillhör inte kampanjen.'; end if;
  if p_expected_revision is null or p_expected_revision<0 or jsonb_typeof(p_figures) is distinct from 'array' then
    raise exception 'Ogiltig stridsförberedelse.' using errcode='22023';
  end if;
  if jsonb_array_length(p_figures)>100 then
    raise exception 'Stridsförberedelsen rymmer högst 100 figurer.' using errcode='22023';
  end if;
  for a in select * from jsonb_to_recordset(p_figures)
    as x(id uuid, kind text, source_id uuid, q integer, r integer, player_visible boolean)
  loop
    if a.id is null or a.source_id is null or a.kind is null or a.q is null or a.r is null
       or a.player_visible is null or a.kind not in ('character','npc_character','npc','monster') then
      raise exception 'Figuren saknar identitet, position eller synlighet.' using errcode='22023';
    end if;
    if exists(select from jsonb_array_elements(normalized) e where e->>'id'=a.id::text
      or ((e->>'q')::int,(e->>'r')::int)=(a.q,a.r)
      or (a.kind='character' and e->>'kind'=a.kind and e->>'source_id'=a.source_id::text)) then
      raise exception 'En figur, rollperson eller starthexagon är dubbelbokad.' using errcode='22023';
    end if;
    if (a.kind in ('character','npc_character') and not exists(
      select from public.characters c where c.id=a.source_id and c.campaign_id=p_campaign
        and c.is_npc=(a.kind='npc_character')))
      or (a.kind='npc' and not exists(select from public.campaign_npcs n where n.id=a.source_id and n.campaign_id=p_campaign))
      or (a.kind='monster' and not exists(select from public.campaign_monsters n where n.id=a.source_id and n.campaign_id=p_campaign))
    then raise exception 'Figuren finns inte i kampanjens register.' using errcode='22023'; end if;

    -- Reuse the board's real bounds, floor mask and blockers, without inserting a figure.
    f.q=a.q; f.r=a.r;
    perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(a.q,a.r)));
    normalized=normalized||jsonb_build_array(jsonb_build_object('id',a.id,'kind',a.kind,'source_id',a.source_id,
      'q',a.q,'r',a.r,'player_visible',a.player_visible));
  end loop;

  -- Revision zero creates an empty slot only. Positive revisions use a
  -- compare-and-set; a second SL tab cannot erase a newly saved draft.
  if p_expected_revision=0 then
    insert into private.adventure_battle_preparations(session_id,campaign_id,map_id,revision,figures)
    values(p_session,p_campaign,p_map,1,normalized) on conflict (session_id,map_id) do nothing
    returning revision into next_revision;
  else
    update private.adventure_battle_preparations
      set figures=normalized, revision=revision+1, saved_at=clock_timestamp()
      where session_id=p_session and campaign_id=p_campaign and map_id=p_map and revision=p_expected_revision
      returning revision into next_revision;
  end if;
  if next_revision is null then raise exception 'Stridsförberedelsen har ändrats. Läs om innan du sparar.'; end if;
  return jsonb_build_object('map_id',p_map,'revision',next_revision,'figures',normalized);
end $$;

-- Old tabs only knew a meeting-wide revision. Do not let one blindly
-- overwrite a different map with the same numeric revision. Reload safely.
create or replace function public.save_adventure_battle_preparation(
  p_campaign uuid,p_session uuid,p_map uuid,p_expected_revision integer,p_figures jsonb)
returns jsonb language plpgsql set search_path='' as $$
begin
  raise exception 'Ladda om Alea innan du sparar uppställningen. Dina tidigare sparade uppställningar finns kvar.';
end $$;

revoke all on function public.read_adventure_battle_preparation_for_map(uuid,uuid,uuid),
  public.save_adventure_battle_preparation_for_map(uuid,uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.read_adventure_battle_preparation_for_map(uuid,uuid,uuid),
  public.save_adventure_battle_preparation_for_map(uuid,uuid,uuid,integer,jsonb) to authenticated;
