-- A detail map is a destination, not a second incarnation of the party.
create table private.adventure_detail_links (
  campaign_id uuid not null,
  overview_id uuid not null,
  detail_id uuid primary key,
  entrances jsonb not null,
  check (overview_id <> detail_id),
  foreign key (overview_id,campaign_id) references public.campaign_maps(id,campaign_id) on delete cascade,
  foreign key (detail_id,campaign_id) references public.campaign_maps(id,campaign_id) on delete cascade
);
create table private.adventure_detail_returns (
  session_id uuid not null,
  detail_id uuid not null references private.adventure_detail_links(detail_id) on delete cascade,
  figure_id uuid not null references public.adventure_map_figures(id) on delete cascade,
  q int not null, r int not null,
  primary key (session_id,detail_id,figure_id),
  foreign key (session_id) references public.game_sessions(id) on delete cascade
);

create function public.adventure_detail_links_for_sl(p_campaign uuid)
returns table(overview_id uuid,detail_id uuid,entrances jsonb)
language sql stable security definer set search_path='' as $$
 select l.overview_id,l.detail_id,l.entrances from private.adventure_detail_links l
 where l.campaign_id=p_campaign and (private.is_campaign_gm(p_campaign) or private.is_admin())
$$;

create function public.save_adventure_detail_link(p_campaign uuid,p_overview uuid,p_detail uuid,p_entrances jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare m public.campaign_maps; cell jsonb; f public.adventure_map_figures;
begin
 if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
  raise exception 'Endast SL får koppla detaljkartor.' using errcode='42501';
 end if;
 if p_overview is null or p_detail is null or p_overview=p_detail then
  raise exception 'Välj två olika kartor.';
 end if;
 -- Serialize link edits in this campaign. The model deliberately has one detail level.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('detail-links:'||p_campaign,0));
 select * into strict m from public.campaign_maps where id=p_detail and campaign_id=p_campaign;
 perform 1 from public.campaign_maps where id=p_overview and campaign_id=p_campaign;
 if not found then raise exception 'Översikten måste tillhöra kampanjen.'; end if;
 if exists(select from private.adventure_detail_links l where l.campaign_id=p_campaign and
     (l.detail_id=p_overview or l.overview_id=p_detail or (l.detail_id=p_detail and l.overview_id<>p_overview))) then
  raise exception 'En detaljkarta kan bara höra till en översikt och kan inte ha egna detaljkartor.';
 end if;
 if jsonb_typeof(p_entrances) is distinct from 'array' then raise exception 'Ange ingångshexar.'; end if;
 if jsonb_array_length(p_entrances) not between 1 and 32 then raise exception 'Ange 1–32 ingångshexar.'; end if;
 for cell in select value from jsonb_array_elements(p_entrances) loop
  if jsonb_typeof(cell) is distinct from 'array' then raise exception 'Varje ingångshex behöver två heltal.'; end if;
  if jsonb_array_length(cell)<>2 or coalesce(cell->>0,'') !~ '^-?[0-9]{1,6}$'
      or coalesce(cell->>1,'') !~ '^-?[0-9]{1,6}$' then raise exception 'Varje ingångshex behöver två heltal.'; end if;
  f.q=(cell->>0)::int; f.r=(cell->>1)::int;
  perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(f.q,f.r)));
 end loop;
 if (select count(distinct ((value->>0)::int,(value->>1)::int)) from jsonb_array_elements(p_entrances))
    <> jsonb_array_length(p_entrances) then raise exception 'Ange olika ingångshexar.'; end if;
 insert into private.adventure_detail_links(campaign_id,overview_id,detail_id,entrances)
 values(p_campaign,p_overview,p_detail,p_entrances)
 on conflict (detail_id) do update set entrances=excluded.entrances;
end $$;

create function private.lock_adventure_encounter_slot(p_session uuid) returns void
language sql set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('adventure-encounter:'||p_session,0))
$$;

-- Guard new starts without ending any open historic encounters during migration.
-- UPDATE is included to prevent reopening an encounter on a different map.
create function private.guard_adventure_encounter_slot() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.settings->>'origin' is distinct from 'adventure' or new.session_id is null
    or new.status not in ('setup','active','paused') then return new; end if;
 if tg_op='UPDATE' then
  if new.session_id=old.session_id and new.map_id=old.map_id
     and old.settings->>'origin'='adventure' and new.status=old.status then return new; end if;
  if old.status='active' and new.status='paused' and new.session_id=old.session_id
     and new.map_id=old.map_id and old.settings->>'origin'='adventure' then return new; end if;
 end if;
 perform private.lock_adventure_encounter_slot(new.session_id);
 if exists(select from public.combat_instances i where i.session_id=new.session_id and i.id<>new.id
     and i.settings->>'origin'='adventure' and i.status in ('setup','active','paused')) then
  raise exception 'Det finns redan en öppen strid i spelmötet. Avsluta den innan nästa strid startas.';
 end if;
 if tg_op='UPDATE' and new.status='active' and old.status='paused' then
  if not exists(select from public.campaign_map_settings s where s.campaign_id=new.campaign_id
                and s.active_map_id=new.map_id) then
   raise exception 'Gör stridens karta aktuell innan du återupptar striden.';
  end if;
  if exists(select from public.combatants c join public.characters ch on ch.id=c.source_id
     and ch.campaign_id=new.campaign_id and not ch.is_npc
     where c.combat_id=new.id and c.source_type='character'
     and not exists(select from public.adventure_map_figures f where f.id::text=c.source_instance_key
      and f.character_id=ch.id and f.session_id=new.session_id and f.map_id=new.map_id)) then
   raise exception 'En eller flera rollpersoner saknas på stridens karta. Avsluta striden och använd kartövergången för att samla gruppen.';
  end if;
 end if;
 return new;
end $$;
create trigger adventure_encounter_session_slot
before insert or update of status,session_id,map_id,settings on public.combat_instances
for each row execute function private.guard_adventure_encounter_slot();

-- Portrait drag and SL's figure picker share an upsert. Allow spontaneous
-- placement without a linked map, but not removing a participant from an open fight.
create function private.keep_adventure_hero_on_encounter_map() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.combat_instances i join public.combatants c on c.combat_id=i.id
   where i.campaign_id=old.campaign_id and i.session_id=old.session_id and i.map_id=old.map_id
     and i.settings->>'origin'='adventure' and i.status in ('setup','active','paused')
     and c.source_type='character' and c.source_id=old.character_id) then
  raise exception 'Rollpersonen är med i en öppen strid. Avsluta striden innan du flyttar figuren till en annan karta.';
 end if;
 return new;
end $$;
create trigger adventure_hero_encounter_map before update of map_id on public.adventure_map_figures
 for each row when(old.character_id is not null and old.map_id is distinct from new.map_id)
 execute function private.keep_adventure_hero_on_encounter_map();
revoke all on function private.keep_adventure_hero_on_encounter_map() from public,anon,authenticated;

create function public.travel_adventure_detail_map(p_campaign uuid,p_session uuid,p_from uuid,p_to uuid)
returns table(campaign_id uuid,active_map_id uuid)
language plpgsql security definer set search_path='' as $$
declare
 l private.adventure_detail_links; g public.game_sessions; f public.adventure_map_figures;
 going_in boolean; next_q int; next_r int; party_count int:=0;
begin
 if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
  raise exception 'Endast SL får flytta gruppen mellan kartor.' using errcode='42501';
 end if;
 select * into strict g from public.game_sessions
 where game_sessions.id=p_session and game_sessions.campaign_id=p_campaign and game_sessions.status='active' for share;
 -- Use the same row order as the existing shared-map selector.
 perform 1 from public.campaign_maps where campaign_maps.id=p_to and campaign_maps.campaign_id=p_campaign for no key update;
 if not found then raise exception 'Målkartan finns inte i kampanjen.'; end if;
 perform 1 from public.campaign_map_settings s where s.campaign_id=p_campaign and s.active_map_id=p_from for update;
 if not found then raise exception 'Den aktuella kartan har ändrats. Ladda om och försök igen.'; end if;
 perform private.lock_adventure_encounter_slot(p_session);
 if exists(select from public.combat_instances i where i.session_id=p_session
      and i.settings->>'origin'='adventure' and i.status in ('setup','active','paused')) then
  raise exception 'Avsluta den öppna striden innan gruppen byter karta.';
 end if;
 select * into l from private.adventure_detail_links dl where dl.campaign_id=p_campaign
   and ((dl.overview_id=p_from and dl.detail_id=p_to) or (dl.detail_id=p_from and dl.overview_id=p_to))
 for share;
 if not found then raise exception 'Kartorna har ingen sparad övergång.'; end if;
 going_in=l.detail_id=p_to;
 if exists(select from public.adventure_map_figures a where a.session_id=p_session
    and a.map_id=p_to and a.character_id is not null) then
  raise exception 'Någon rollperson är redan placerad på målkartan. Samla gruppen först.';
 end if;
 for f in select * from public.adventure_map_figures a where a.session_id=p_session
  and a.map_id=p_from and a.character_id is not null order by a.id for update loop
  party_count=party_count+1;
  if going_in then
   select (e.cell->>0)::int,(e.cell->>1)::int into next_q,next_r
    from jsonb_array_elements(l.entrances) with ordinality e(cell,n)
    where not exists(select from public.adventure_map_figures a where a.session_id=p_session
       and a.map_id=p_to and a.q=(e.cell->>0)::int and a.r=(e.cell->>1)::int)
    order by e.n limit 1;
   if not found then raise exception 'Det finns inte tillräckligt med lediga ingångshexar. Ingen flyttades.'; end if;
   insert into private.adventure_detail_returns(session_id,detail_id,figure_id,q,r)
   values(p_session,l.detail_id,f.id,f.q,f.r)
   on conflict(session_id,detail_id,figure_id) do update set q=excluded.q,r=excluded.r;
  else
   select x.q,x.r into next_q,next_r from private.adventure_detail_returns x
    where x.session_id=p_session and x.detail_id=l.detail_id and x.figure_id=f.id;
   if not found then raise exception 'En rollperson saknar sparad plats på översikten. Ingen flyttades.'; end if;
   if exists(select from public.adventure_map_figures a where a.session_id=p_session
      and a.map_id=p_to and a.q=next_q and a.r=next_r) then
    raise exception 'En återgångshex är upptagen på översikten. Ingen flyttades.';
   end if;
  end if;
  -- The existing figure destination triggers still enforce map bounds, masks and blocking geometry.
  update public.adventure_map_figures a set map_id=p_to,q=next_q,r=next_r where a.id=f.id;
 end loop;
 if party_count=0 then raise exception 'Det finns inga rollpersoner utplacerade på den aktuella kartan.'; end if;
 if not going_in then
  delete from private.adventure_detail_returns x where x.session_id=p_session and x.detail_id=l.detail_id;
 end if;
 perform 1 from public.set_shared_current_map(p_campaign,p_to);
 if exists(select from public.adventure_map_figures a where a.session_id=p_session
    and a.map_id=p_to and a.character_id is not null and a.player_visible
    and private.adventure_figure_discovered(a.map_id,a.campaign_id,a.q,a.r) is not true) then
  raise exception 'En ankomstplats är inte utforskad i spelarvyn. Markera ingången som utforskad först. Ingen flyttades.';
 end if;
 perform private.send_session_gather(p_campaign,p_session,'map',p_to,pg_catalog.gen_random_uuid());
 return query select p_campaign,p_to;
end $$;

revoke all on function private.lock_adventure_encounter_slot(uuid),private.guard_adventure_encounter_slot() from public,anon,authenticated;
revoke all on function public.adventure_detail_links_for_sl(uuid),public.save_adventure_detail_link(uuid,uuid,uuid,jsonb),
 public.travel_adventure_detail_map(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.adventure_detail_links_for_sl(uuid),public.save_adventure_detail_link(uuid,uuid,uuid,jsonb),
 public.travel_adventure_detail_map(uuid,uuid,uuid,uuid) to authenticated;
