-- Opt in one map at a time. Nothing is imported or made visible on installation.
do $install$
begin
create table private.place_maps (
 map_id uuid primary key, campaign_id uuid not null, revision int not null default 0,
 draft jsonb not null default '{"figures":[],"links":[],"terrain":[]}', published jsonb,
 enabled boolean not null default false, played_session uuid,
 foreign key(map_id,campaign_id) references public.campaign_maps(id,campaign_id) on delete cascade
);
create index place_maps_campaign on private.place_maps(campaign_id);
create table private.place_history (
 map_id uuid, revision int, campaign_id uuid not null, operation text not null,
 snapshot jsonb not null, author uuid, saved_at timestamptz not null default now(),
 primary key(map_id,revision)
);
create table private.place_returns (
 campaign_id uuid, figure_id uuid references public.adventure_map_figures(id) on delete cascade,
 destination uuid, origin uuid, q int not null, r int not null,
 primary key(figure_id,destination)
);
revoke all on private.place_maps,private.place_returns,private.place_history from public,anon,authenticated;

-- The existing exploration rows are the live pieces. Their identity is also
-- used by combat, summons, owner checks and the shared vital values.
alter table public.adventure_map_figures
 add column footprint jsonb, add column place_side text check(place_side in ('heroes','neutral','enemies')),
 add column place_participates boolean not null default true,
 add column place_art text not null default 'auto' check(place_art in ('auto','label'));

create function private.place_cells(x int,y int,fp jsonb) returns table(q int,r int)
language sql immutable set search_path='' as $fn$
 select * from public.alea_footprint_cells(x,y,coalesce(fp->>'shape','single'),coalesce((fp->>'facing')::int,0))
$fn$;

-- Reuse the exact deployed mask, object and edge checks for every occupied cell,
-- including the intermediate steps of a multi-hex move.
execute replace(pg_get_functiondef('private.adventure_check_path(public.campaign_maps,public.adventure_map_figures,jsonb)'::regprocedure),
 'FUNCTION private.adventure_check_path(', 'FUNCTION private.place_check_ground(');
revoke all on function private.place_check_ground(public.campaign_maps,public.adventure_map_figures,jsonb) from public,anon,authenticated;
create or replace function private.adventure_check_path(m public.campaign_maps,f public.adventure_map_figures,route jsonb)
returns void language plpgsql stable security definer set search_path='' as $fn$
declare piece public.adventure_map_figures; d record; shifted jsonb; board jsonb;
begin
 select published into board from private.place_maps where map_id=m.id and enabled;
 if board is null or f.id is null then
   perform private.place_check_ground(m,f,route);return;
 end if;
 select * into piece from public.adventure_map_figures where id=f.id and campaign_id=m.campaign_id;
 for d in select * from private.place_cells(0,0,coalesce(f.footprint,piece.footprint)) loop
  select jsonb_agg(jsonb_build_array((p->>0)::int+d.q,(p->>1)::int+d.r) order by n)
   into shifted from jsonb_array_elements(route) with ordinality t(p,n);
  if exists(select from jsonb_array_elements(shifted) p
    join public.adventure_map_figures a on a.map_id=m.id and a.session_id=coalesce(f.session_id,piece.session_id) and a.id<>f.id
    cross join lateral private.place_cells(a.q,a.r,a.footprint) b
    where (b.q,b.r)=((p->>0)::int,(p->>1)::int))
   or exists(select from jsonb_array_elements(shifted) p,jsonb_array_elements(board->'terrain') h
    where h->>'movement_mode'='blocked' and (h->>'q',h->>'r')=(p->>0,p->>1))
  then raise exception 'Färdvägen är blockerad.'; end if;
  piece.q:=f.q+d.q;piece.r:=f.r+d.r;
  perform private.place_check_ground(m,piece,shifted);
 end loop;
end $fn$;

create function private.place_position_guard() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare m public.campaign_maps;
begin
 if exists(select from private.place_maps where map_id=new.map_id and enabled) then
  perform pg_advisory_xact_lock(hashtextextended(new.map_id::text,42));
  select * into strict m from public.campaign_maps where id=new.map_id;
  perform private.adventure_check_path(m,new,jsonb_build_array(jsonb_build_array(new.q,new.r)));
 end if;
 return new;
end $fn$;
create trigger place_position before insert or update of map_id,session_id,q,r,footprint on public.adventure_map_figures
 for each row execute function private.place_position_guard();

-- Keep the existing, GM-only preparation lookup as the mode switch. Older maps
-- still return exactly the old payload. The board needs no extra polling call.
create or replace function public.read_adventure_battle_preparation_for_map(p_campaign uuid,p_session uuid,p_map uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare b private.place_maps;
begin
 if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
  raise exception 'Endast SL kan läsa stridsförberedelsen.' using errcode='42501';
 end if;
 select * into b from private.place_maps where campaign_id=p_campaign and map_id=p_map and enabled;
 if found then
  return jsonb_build_object('map_id',p_map,'placeMode',true,'revision',b.revision,
   'ready',coalesce(b.played_session=p_session,false),'links',b.published->'links',
   'canReturn',exists(select from private.place_returns where campaign_id=p_campaign and destination=p_map));
 end if;
 return (select jsonb_build_object('map_id',p.map_id,'revision',p.revision,'figures',p.figures)
   from private.adventure_battle_preparations p join public.game_sessions s on s.id=p.session_id and s.campaign_id=p.campaign_id
   where p.campaign_id=p_campaign and p.session_id=p_session and p.map_id=p_map and s.status='active');
end $fn$;

create function private.place_name(c uuid,k text,src uuid) returns text
language sql stable set search_path='' as $fn$
 select name from public.characters where campaign_id=c and id=src and k in ('character','npc_character') and is_npc=(k='npc_character')
 union all select name from public.campaign_monsters where campaign_id=c and id=src and active and k='monster'
 union all select name from public.campaign_npcs where campaign_id=c and id=src and active and k='npc'
$fn$;

-- Read-only import proposal. Slot UUIDs distinguish repeated monsters. Never
-- match on title, ordering or proximity. Historical fights remain untouched.
create function private.place_import(m public.campaign_maps,s uuid) returns jsonb
language plpgsql stable set search_path='' as $fn$
declare pieces jsonb; terrain jsonb; loc uuid; links jsonb:='[]'; stamp text;
begin
 select location_id into strict loc from public.campaign_combat_scenes where id=s and campaign_id=m.campaign_id and map_id=m.id;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'kind',case when c.is_npc then 'npc_character' else a.source_type end,
   'source_id',a.source_id,'name',a.name,'q',a.start_q,'r',a.start_r,'player_visible',a.visible_to_players,
   'footprint',coalesce(a.state->'footprint','{"shape":"single","facing":0}'),
   'side',coalesce(a.state->>'side',case when c.is_npc or a.source_type='npc' then 'neutral' when a.source_type='monster' then 'enemies' else 'heroes' end),
   'art','auto','participates',true) order by a.sort_order,a.id),'[]') into pieces
 from public.campaign_combat_scene_combatants a left join public.characters c on c.id=a.source_id and c.campaign_id=m.campaign_id where a.scene_id=s;
 select coalesce(jsonb_agg(to_jsonb(h)-'id'-'scene_id'-'updated_at'-'created_at' order by h.q,h.r),'[]') into terrain
 from public.campaign_combat_scene_hexes h where h.scene_id=s;
 if loc is not null then links:=jsonb_build_array(jsonb_build_object('location',loc,'cells','[]'::jsonb));end if;
 select md5(jsonb_build_array(to_jsonb(t),pieces,terrain,(select jsonb_agg(to_jsonb(a) order by a.id) from public.campaign_combat_scene_combatants a where a.scene_id=s))::text)
 into stamp from public.campaign_combat_scenes t where t.id=s;
 return jsonb_build_object('scene',s,'stamp',stamp,'figures',pieces,'links',links,'terrain',terrain);
end $fn$;

create function private.place_errors(m public.campaign_maps,doc jsonb) returns jsonb
language plpgsql stable set search_path='' as $fn$
declare errors jsonb:='[]'; occupied text[]:='{}'; ids uuid[]:='{}'; heroes uuid[]:='{}'; locations uuid[]:='{}';
 a jsonb; l jsonb; p jsonb; fp jsonb; d record; f public.adventure_map_figures; key text; id uuid; entries text[]; ppm float8;
begin
 if jsonb_typeof(doc->'figures') is distinct from 'array' or jsonb_typeof(doc->'links') is distinct from 'array'
   or jsonb_typeof(doc->'terrain') is distinct from 'array' then raise exception 'Ogiltig kartgrund.';end if;
 select (configuration->>'pixelsPerMeter')::float8 into ppm from public.campaign_map_academy where map_id=m.id;
 if coalesce(ppm,m.pixels_per_meter,0)<=0 then errors:=errors||jsonb_build_array('Ange kartans skala i Kartakademin.');end if;
 if jsonb_array_length(doc->'links')=0 then errors:=errors||jsonb_build_array('Koppla minst en plats.');end if;
 for a in select value from jsonb_array_elements(doc->'figures') loop
  begin
   id:=(a->>'id')::uuid;
   if id is null or id=any(ids) then raise exception 'Figuren saknar eget ID.';end if;
   ids:=array_append(ids,id);
   if private.place_name(m.campaign_id,a->>'kind',(a->>'source_id')::uuid) is null then raise exception 'Källa saknas i kampanjen.';end if;
   if a->>'kind' in ('character','npc_character') then
    if (a->>'source_id')::uuid=any(heroes) then raise exception 'Samma rollformulär används två gånger.';end if;
    heroes:=array_append(heroes,(a->>'source_id')::uuid);
   end if;
   fp:=a->'footprint';
   if coalesce(fp->>'shape','') not in ('single','line2','triangle3','line3','giant7')
     or coalesce((fp->>'facing')::int,-1) not between 0 and 5
     or coalesce(a->>'side','') not in ('heroes','neutral','enemies')
     or coalesce(a->>'art','') not in ('auto','label')
     or jsonb_typeof(a->'player_visible') is distinct from 'boolean'
     or jsonb_typeof(a->'participates') is distinct from 'boolean' then raise exception 'Kontrollera form, riktning, sida och synlighet.';end if;
   if a->>'q' is null or a->>'r' is null then raise exception 'Välj en starthex.';end if;
   for d in select * from private.place_cells((a->>'q')::int,(a->>'r')::int,fp) loop
    key:=d.q||','||d.r;
    if key=any(occupied) then raise exception 'Överlappning på hex %.',key;end if;
    if exists(select from jsonb_array_elements(doc->'terrain') h where h->>'movement_mode'='blocked' and (h->>'q',h->>'r')=(d.q::text,d.r::text))
      then raise exception 'Spärrad terräng på hex %.',key;end if;
    f.q:=d.q;f.r:=d.r;
    begin perform private.place_check_ground(m,f,jsonb_build_array(jsonb_build_array(f.q,f.r)));
    exception when raise_exception then raise exception 'Hex % är blockerad eller utanför kartan.',key;end;
    occupied:=array_append(occupied,key);
   end loop;
  exception when others then errors:=errors||jsonb_build_array(coalesce(a->>'name','Figur')||' · '||sqlerrm);end;
 end loop;
 for l in select value from jsonb_array_elements(doc->'links') loop
  begin
   id:=(l->>'location')::uuid;
   if id=any(locations) or not exists(select from public.campaign_locations where campaign_id=m.campaign_id and campaign_locations.id=(l->>'location')::uuid)
    then raise exception 'Kontrollera platskopplingen.';end if;
   locations:=array_append(locations,id);entries:='{}';
   if jsonb_typeof(l->'cells') is distinct from 'array' then raise exception 'Ogiltig ingång.';end if;
   for p in select value from jsonb_array_elements(l->'cells') loop
    f.q:=(p->>0)::int;f.r:=(p->>1)::int;key:=f.q||','||f.r;
    if key is null or key=any(entries) then raise exception 'Välj skilda ingångshexar.';end if;
    entries:=array_append(entries,key);
    perform private.place_check_ground(m,f,jsonb_build_array(jsonb_build_array(f.q,f.r)));
   end loop;
  exception when others then errors:=errors||jsonb_build_array('Ingång · '||sqlerrm);end;
 end loop;
 return errors;
end $fn$;

-- Return exact identities for manual reconciliation. Never guess which of
-- several equal source creatures corresponds to a played actor.
create function private.place_previous(m public.campaign_maps) returns jsonb
language sql stable set search_path='' as $fn$
 with last_fight as (
  select id from public.combat_instances where map_id=m.id and campaign_id=m.campaign_id and status='completed'
    and settings->>'origin'='adventure' order by completed_at desc nulls last,created_at desc limit 1
 )
 select coalesce(jsonb_agg(jsonb_build_object('actor',a.id,'figure',a.source_instance_key,'source',a.source_id,
   'type',a.source_type,'name',a.name_snapshot,'q',a.q,'r',a.r,'visible',a.visible_to_players,'status',a.status,
   'kp',a.current_kp,'psy',a.current_psy,'footprint',a.state->'footprint') order by a.id),'[]')
 from public.combatants a join last_fight i on i.id=a.combat_id
 where not (a.state?'summoning_action_id')
$fn$;

create function private.place_start_map(m public.campaign_maps,b private.place_maps,s uuid,travelling boolean)
returns void language plpgsql set search_path='' as $fn$
declare a jsonb; k text; src uuid; fid uuid; prev jsonb; prior jsonb; fp jsonb; old_rows jsonb;
begin
 if b.played_session=s then return;end if;
 if exists(select from public.adventure_map_figures where map_id=m.id and session_id<>s and session_id is distinct from b.played_session) then
  raise exception 'Kartan innehåller figurer från ett annat spelmöte. Granska dem innan kartan öppnas.';
 end if;
 if b.played_session is not null then
  if exists(select from public.game_sessions where id=b.played_session and status='active') then
    raise exception 'Avsluta det tidigare spelmötet först.';end if;
  -- Carry live identities, including summon bonds, across meetings. Historical
  -- encounter rows are never moved. Archive the outgoing board before transfer.
  select coalesce(jsonb_agg(to_jsonb(f)),'[]') into old_rows from public.adventure_map_figures f
    where f.map_id=m.id and f.session_id=b.played_session;
  insert into private.place_history values(m.id,b.revision+1,m.campaign_id,'resume',
    jsonb_build_object('session',b.played_session,'figures',old_rows,'published',b.published),auth.uid(),now());
  update public.adventure_map_figures set session_id=s where map_id=m.id and session_id=b.played_session;
  update private.place_maps set revision=revision+1 where map_id=m.id;
 else
  prev:=private.place_previous(m);
  if exists(select from jsonb_array_elements(prev) p where not exists(
    select from jsonb_array_elements(b.published->'figures') x where x->>'prior'=p->>'actor')) then
    raise exception 'Koppla alla deltagare från senaste striden innan kartan tas i bruk.';end if;
  for a in select value from jsonb_array_elements(b.published->'figures') loop
   k:=a->>'kind';src:=(a->>'source_id')::uuid;fid:=(a->>'id')::uuid;
   select value into prior from jsonb_array_elements(prev) where value->>'actor'=a->>'prior';
   if a->>'prior' is not null and (prior is null or (prior->>'source')::uuid<>src or
     prior->>'type'<>case when k='npc_character' then 'character' else k end) then
    raise exception 'Tidigare deltagare stämmer inte för %.',a->>'name';end if;
   if k='character' and (travelling or exists(select from public.adventure_map_figures where session_id=s and character_id=src)) then continue;end if;
   if prior->>'status' in ('dead','defeated','removed') then continue;end if;
   if prior is not null and prior->>'figure' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then fid:=(prior->>'figure')::uuid;end if;
   fp:=coalesce(nullif(prior->'footprint','null'),a->'footprint');
   if exists(select from public.adventure_map_figures f where f.id=fid) then
    if not exists(select from public.adventure_map_figures f where f.id=fid and f.map_id=m.id and f.session_id=s
      and coalesce(f.character_id,f.npc_character_id,f.npc_id,f.monster_id)=src) then
     raise exception 'Figuren är redan placerad i en annan uppställning.';end if;
    update public.adventure_map_figures set footprint=fp,place_side=a->>'side',place_participates=(a->>'participates')::boolean,place_art=a->>'art' where id=fid;
   else
    insert into public.adventure_map_figures(id,campaign_id,session_id,map_id,name,q,r,player_visible,
     character_id,npc_character_id,npc_id,monster_id,footprint,place_side,place_participates,place_art)
    values(fid,m.campaign_id,s,m.id,coalesce(nullif(trim(a->>'name'),''),private.place_name(m.campaign_id,k,src)),
      coalesce((prior->>'q')::int,(a->>'q')::int),coalesce((prior->>'r')::int,(a->>'r')::int),
      coalesce((prior->>'visible')::boolean,(a->>'player_visible')::boolean),
      case when k='character' then src end,case when k='npc_character' then src end,
      case when k='npc' then src end,case when k='monster' then src end,fp,a->>'side',(a->>'participates')::boolean,a->>'art');
   end if;
   if prior is not null and k in ('monster','npc') then
    insert into private.figure_vital_owner values(m.campaign_id,fid,(prior->>'actor')::uuid)
    on conflict(campaign,figure) do nothing;
   end if;
  end loop;
 end if;
 update private.place_maps set played_session=s where map_id=m.id;
end $fn$;

-- Per-location entrances share the same destination board. Group moves and
-- return coordinates commit together, or every figure remains where it was.
create function private.place_travel(m public.campaign_maps,b private.place_maps,s uuid,loc uuid,back boolean)
returns uuid language plpgsql set search_path='' as $fn$
declare src uuid; dest uuid; f public.adventure_map_figures; cells jsonb; x int;y int; moved int:=0; destboard private.place_maps; target public.campaign_maps;
begin
 select active_map_id into src from public.campaign_map_settings where campaign_id=m.campaign_id for update;
 if src is null or (back and src<>m.id) or (not back and src=m.id) then raise exception 'Kontrollera vilken karta som är aktuell.';end if;
 if back then
  select distinct origin into strict dest from private.place_returns where campaign_id=m.campaign_id and destination=m.id;
  select * into destboard from private.place_maps where map_id=dest and enabled for update;
  if found then
   select * into strict target from public.campaign_maps where id=dest and campaign_id=m.campaign_id;
   perform private.place_start_map(target,destboard,s,true);
  end if;
 else
  dest:=m.id;
  select l->'cells' into strict cells from jsonb_array_elements(b.published->'links') l
   where (l->>'location')::uuid=loc and exists(select from public.campaign_locations where id=loc and campaign_id=m.campaign_id);
  if exists(select from private.place_returns where destination=dest) then raise exception 'Återvänd via den sparade returvägen först.';end if;
 end if;
 for f in select * from public.adventure_map_figures where map_id=src and session_id=s and character_id is not null order by id for update loop
  if back then
   delete from private.place_returns t where t.figure_id=f.id and t.destination=src and t.origin=dest returning t.q,t.r into x,y;
   if not found then raise exception 'Returposition saknas för en rollperson.';end if;
  else
   select (p->>0)::int,(p->>1)::int into x,y from jsonb_array_elements(cells) with ordinality t(p,n)
   where not exists(select from public.adventure_map_figures a cross join lateral private.place_cells(a.q,a.r,a.footprint) h
     where a.map_id=dest and a.session_id=s and (h.q,h.r)=((p->>0)::int,(p->>1)::int)) order by n limit 1;
   if not found then raise exception 'För få lediga ingångshexar. Ingen flyttades.';end if;
   insert into private.place_returns values(m.campaign_id,f.id,dest,src,f.q,f.r);
  end if;
  update public.adventure_map_figures set map_id=dest,q=x,r=y where id=f.id;
  moved:=moved+1;
 end loop;
 if moved=0 then raise exception 'Gruppen saknar utplacerade rollpersoner på den aktuella kartan.';end if;
 perform 1 from public.set_shared_current_map(m.campaign_id,dest);
 if exists(select from public.adventure_map_figures a where a.map_id=dest and a.session_id=s and a.character_id is not null
   and a.player_visible and private.adventure_figure_discovered(dest,m.campaign_id,a.q,a.r) is not true)
 then raise exception 'En ankomstplats är inte utforskad i spelarvyn. Ingen flyttades.';end if;
 perform private.send_session_gather(m.campaign_id,s,'map',dest,gen_random_uuid());
 return dest;
end $fn$;

create function public.place_map_editor(p_campaign uuid,p_map uuid,p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare m public.campaign_maps;b private.place_maps;errors jsonb;doc jsonb;src jsonb;previous jsonb;s uuid;dest uuid;scene_count int;
begin
 if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
  raise exception 'Endast SL får hantera kartans grund.' using errcode='42501';end if;
 if p_action='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('map',map_id,'enabled',enabled,'revision',revision,
   'draft',draft->'links','live',published->'links','changed',draft is distinct from published))
   from private.place_maps where campaign_id=p_campaign),'[]');
 end if;
 select * into strict m from public.campaign_maps where id=p_map and campaign_id=p_campaign;
 if p_action='preview' then
  -- Apply the same discovery test as read_adventure_player_figures. This does
  -- not place any pieces, reveal a room or change the shared map.
  return coalesce((select jsonb_agg(a->>'id') from jsonb_array_elements(p_data->'figures') a
   where a->>'player_visible'='true' and a->>'q' is not null and a->>'r' is not null
    and private.adventure_figure_discovered(p_map,p_campaign,(a->>'q')::int,(a->>'r')::int)),'[]');
 end if;
 if p_action='import' then return private.place_import(m,(p_data->>'scene')::uuid);end if;
 if p_action not in ('read','save','enable','disable','open','enter','return') or p_action is null then raise exception 'Okänd kartåtgärd.';end if;
 if p_action<>'read' then
  perform pg_advisory_xact_lock(hashtextextended(p_campaign::text,43));
  perform pg_advisory_xact_lock(hashtextextended(p_map::text,42));
  insert into private.place_maps(map_id,campaign_id) values(p_map,p_campaign) on conflict do nothing;
 end if;
 select * into b from private.place_maps where map_id=p_map;
 if p_action<>'read' and b.revision is distinct from (p_data->>'revision')::int then
  raise exception 'Kartan har ändrats. Läs in den igen innan du sparar.' using errcode='40001';end if;
 if p_action in ('open','enter','return','enable','disable') then
  if exists(select from public.combat_instances where campaign_id=p_campaign and status in ('setup','active','paused') and map_id=p_map)
   then raise exception 'Avsluta kartans öppna strid före bytet.';end if;
 end if;
 if p_action in ('open','enter','return') then
  if not b.enabled then raise exception 'Aktivera kartans grund först.';end if;
  s:=(p_data->>'session')::uuid;
  perform 1 from public.game_sessions where id=s and campaign_id=p_campaign and status='active' for share;
  if not found then raise exception 'Öppna ett spelmöte först.';end if;
  perform private.lock_adventure_encounter_slot(s);
  if p_action<>'open' and exists(select from public.combat_instances where session_id=s and status in ('active','paused','setup'))
   then raise exception 'Avsluta striden före kartbyte.';end if;
  perform private.place_start_map(m,b,s,p_action='enter');
  dest:=p_map;
  if p_action<>'open' then dest:=private.place_travel(m,b,s,(p_data->>'location')::uuid,p_action='return');end if;
  return jsonb_build_object('map',dest);
 end if;
 previous:=private.place_previous(m);
 select count(*) into scene_count from public.campaign_combat_scenes where map_id=p_map and campaign_id=p_campaign;
 if p_action='save' then
  doc:=p_data->'draft';
  if jsonb_typeof(doc) is distinct from 'object' or length(doc::text)>1000000 then raise exception 'Ogiltig kartgrund.';end if;
  if jsonb_typeof(doc->'figures') is distinct from 'array' or jsonb_typeof(doc->'links') is distinct from 'array'
    or jsonb_typeof(doc->'terrain') is distinct from 'array' then raise exception 'Ogiltig kartgrund.';end if;
  update private.place_maps set draft=doc where map_id=p_map;
 elsif p_action='enable' then
  doc:=b.draft;
  errors:=private.place_errors(m,doc);
  if jsonb_array_length(errors)>0 then raise exception '%',errors->>0;end if;
  if doc?'scene' and scene_count=0 then raise exception 'Den importerade scenens kartkoppling har ändrats.';end if;
  if scene_count>0 then
   if scene_count>1 then raise exception 'Flera scener delar kartan. Behåll dem tills varje uppställning har en egen plan.';end if;
   if doc->>'scene' is null then raise exception 'Importera den befintliga scenen och granska den först.';end if;
   src:=private.place_import(m,(doc->>'scene')::uuid);
   if src->>'stamp' is distinct from doc->>'stamp' or src->'terrain' is distinct from doc->'terrain' then
    raise exception 'Scenen har ändrats. Jämför på nytt före byte.';end if;
  end if;
  if b.played_session is null then
   if exists(select from jsonb_array_elements(doc->'figures') x where x->>'prior' is not null and not exists(
     select from jsonb_array_elements(previous) p where p->>'actor'=x->>'prior' and p->>'source'=x->>'source_id'))
    then raise exception 'En tidigare individ har ändrats. Granska kopplingarna.';end if;
   if exists(select from public.adventure_map_figures f where f.map_id=p_map and f.character_id is null
     and not exists(select from private.adventure_summons bond where bond.id=f.id)
     and not exists(select from jsonb_array_elements(doc->'figures') x where x->>'id'=f.id::text)
     and not exists(select from jsonb_array_elements(previous) p where p->>'figure'=f.id::text))
    then raise exception 'Det finns redan andra individer på kartan. Behåll äldre väg tills de har kopplats till grunden.';end if;
   if exists(select from jsonb_array_elements(previous) p where
     (select count(*) from jsonb_array_elements(doc->'figures') x where x->>'prior'=p->>'actor' and x->>'source_id'=p->>'source')<>1)
    then raise exception 'Koppla varje tidigare deltagare till exakt en grundfigur.';end if;
   if (jsonb_array_length(previous)>0 or exists(select from private.adventure_battle_preparations where map_id=p_map)
       or exists(select from public.adventure_map_figures where map_id=p_map)) and (p_data->>'reviewed') is distinct from 'true'
    then raise exception 'Granska tidigare spel och sparade förberedelser först.';end if;
  end if;
  update private.place_maps set enabled=true,published=doc where map_id=p_map;
 elsif p_action='disable' then
  if exists(select from private.place_returns where destination=p_map or origin=p_map) then raise exception 'Återvänd med gruppen innan bytet.';end if;
  if b.played_session is not null then
   raise exception 'Kartan har tagits i bruk. Bevara spelläget och granska återgången separat.';end if;
  update private.place_maps set enabled=false where map_id=p_map;
 end if;
 if p_action<>'read' then
  update private.place_maps set revision=revision+1 where map_id=p_map returning * into b;
  insert into private.place_history values(p_map,b.revision,p_campaign,p_action,to_jsonb(b),auth.uid(),now());
 end if;
 doc:=coalesce(b.draft,'{"figures":[],"links":[],"terrain":[]}'::jsonb);
 return jsonb_build_object('draft',doc,'revision',coalesce(b.revision,0),'enabled',coalesce(b.enabled,false),'published',b.published,
  'played',b.played_session is not null,'errors',private.place_errors(m,doc),'previous',previous,
  'scenes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from public.campaign_combat_scenes where map_id=p_map and campaign_id=p_campaign),'[]'),
  'current',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'q',q,'r',r,'source_id',coalesce(character_id,npc_character_id,npc_id,monster_id)))
   from public.adventure_map_figures where map_id=p_map),'[]'),
  'preparations',coalesce((select jsonb_agg(figures) from private.adventure_battle_preparations where map_id=p_map),'[]'),
  'scale',(select configuration->'pixelsPerMeter' from public.campaign_map_academy where map_id=p_map));
end $fn$;

-- A place encounter has no dependency on the scene catalogue. Only the GM
-- supplies the normal combat engine's stats. Identity, ownership, side, occupied
-- cells and visibility come from the locked live board.
create function public.play_place_encounter(p_map uuid,p_session uuid,p_revision int,p_actors jsonb,p_initiative jsonb)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare m public.campaign_maps;b private.place_maps;f public.adventure_map_figures;a jsonb;
 fight uuid:=gen_random_uuid();first_id uuid;src uuid;owner_id_ uuid;ppm float8;n int:=0; side_ text;
begin
 select * into strict m from public.campaign_maps where id=p_map;
 if (private.is_campaign_gm(m.campaign_id) or private.is_admin()) is not true then
  raise exception 'Endast SL får starta strid.' using errcode='42501';end if;
 perform 1 from public.game_sessions where id=p_session and campaign_id=m.campaign_id and status='active' for share;
 if not found then raise exception 'Öppna ett spelmöte först.';end if;
 perform 1 from public.campaign_map_settings where campaign_id=m.campaign_id and active_map_id=p_map for share;
 if not found then raise exception 'Gör kartan aktuell först.';end if;
 perform private.lock_adventure_encounter_slot(p_session);
 perform pg_advisory_xact_lock(hashtextextended(p_map::text,42));
 select * into b from private.place_maps where map_id=p_map and enabled and played_session=p_session and revision=p_revision for share;
 if not found then raise exception 'Öppna den aktuella kartgrunden först.';end if;
 select id into first_id from public.combat_instances where session_id=p_session and map_id=p_map and settings?'place_revision'
  and status in ('setup','active','paused');
 if found then return first_id;end if;
 select (configuration->>'pixelsPerMeter')::float8 into ppm from public.campaign_map_academy where map_id=p_map;
 ppm:=coalesce(ppm,m.pixels_per_meter);
 if ppm is null or ppm<=0 then raise exception 'Ange kartans skala.';end if;
 insert into public.combat_instances(id,campaign_id,session_id,map_id,name,status,round_number,phase,initiative,settings,started_by,started_at)
 values(fight,m.campaign_id,p_session,p_map,m.name,'active',1,'movement',p_initiative,
  jsonb_build_object('origin','adventure','place_revision',b.revision,'rows',m.height/(1.5*ppm),'hex_scale',1),auth.uid(),now());
 for f in select * from public.adventure_map_figures where session_id=p_session and map_id=p_map and place_participates for update loop
  n:=n+1;
  select value into strict a from jsonb_array_elements(p_actors) where value->>'figure_id'=f.id::text;
  src:=coalesce(f.character_id,f.npc_character_id,f.npc_id,f.monster_id);
  if (f.q,f.r,src,f.player_visible) is distinct from ((a->>'q')::int,(a->>'r')::int,(a->>'source_id')::uuid,(a->>'visible_to_players')::boolean)
   then raise exception 'Figurerna har ändrats. Läs om före start.';end if;
  perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(f.q,f.r)));
  if f.player_visible and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r) is not true then
   raise exception '% står utanför utforskad yta. Dölj figuren eller markera området som utforskat först.',f.name;
  end if;
  select c.owner_id into owner_id_ from public.characters c where c.id=f.character_id and c.campaign_id=m.campaign_id;
  side_:=coalesce(f.place_side,case when f.character_id is not null then 'heroes' when f.monster_id is not null then 'enemies' else 'neutral' end);
  insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,name_snapshot,side,controller_user_id,
   q,r,flying,visible_to_players,current_kp,max_kp,current_psy,max_psy,movement_max,movement_remaining,status,state,sort_order)
  values((a->>'id')::uuid,fight,m.campaign_id,case when f.monster_id is not null then 'monster' when f.npc_id is not null then 'npc' else 'character' end,
   src,f.id::text,f.name,side_,owner_id_,f.q,f.r,coalesce((a->>'flying')::boolean,false),f.player_visible,
   (a->>'current_kp')::int,(a->>'max_kp')::int,(a->>'current_psy')::int,(a->>'max_psy')::int,
   (a->>'movement_max')::numeric,(a->>'movement_max')::numeric,'active',
   ((a->'state')-'scene_actor_id'-'scene_combatant_id')||jsonb_build_object('footprint',coalesce(f.footprint,a#>'{state,footprint}')),
   (a->>'sort_order')::int);
 end loop;
 if n=0 or n is distinct from jsonb_array_length(p_actors) then raise exception 'Kontrollera stridens deltagare.';end if;
 insert into public.combat_hexes(combat_id,campaign_id,q,r,movement_mode,sight_mode,movement_cost,notes)
 select fight,m.campaign_id,h.q,h.r,h.movement_mode,h.sight_mode,h.movement_cost,h.notes
 from jsonb_populate_recordset(null::public.combat_hexes,b.published->'terrain') h;
 if exists(select from jsonb_array_elements_text(p_initiative->'order') o where not exists(
   select from public.combatants c where c.combat_id=fight and c.visible_to_players and c.id=o.value::uuid)) then
   raise exception 'Initiativet innehåller en dold eller okänd figur.';end if;
 select id into first_id from public.combatants where combat_id=fight and visible_to_players and status='active'
   and id=(p_initiative->'order'->>0)::uuid;
 if not found then raise exception 'Välj minst en synlig, aktiv deltagare.';end if;
 update public.combat_instances set active_actor_id=first_id where id=fight;
 return fight;
end $fn$;

-- Movement already follows the real exploration UUID through follow_adventure_combatant.
-- Also persist reveals, rotation and the outcome. Keep defeated figures in
-- combat history, excluding them from later exploration and initiative.
create function private.place_actor_changed() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare i public.combat_instances;
begin
 select * into i from public.combat_instances where id=new.combat_id and settings?'place_revision' and status in ('setup','active','paused');
 if not found or new.state?'summoning_action_id' then return null;end if;
 update public.adventure_map_figures f set player_visible=new.visible_to_players,
   footprint=coalesce(new.state->'footprint',f.footprint)
 where f.id::text=new.source_instance_key and f.session_id=i.session_id and f.map_id=i.map_id
   and (f.player_visible,f.footprint) is distinct from (new.visible_to_players,coalesce(new.state->'footprint',f.footprint));
 return null;
end $fn$;
create trigger place_actor_changed after update of visible_to_players,state on public.combatants
 for each row when (new.visible_to_players is distinct from old.visible_to_players or new.state->'footprint' is distinct from old.state->'footprint')
 execute function private.place_actor_changed();
create function private.place_finished() returns trigger
language plpgsql security definer set search_path='' as $fn$
begin
 delete from public.adventure_map_figures f using public.combatants a where a.combat_id=new.id
  and f.map_id=new.map_id and f.session_id=new.session_id and f.id::text=a.source_instance_key and f.character_id is null
  and not (a.state?'summoning_action_id') and (a.status in ('dead','defeated','removed') or a.current_kp=0);
 return null;
end $fn$;
create trigger place_finished after update of status on public.combat_instances
 for each row when (new.settings?'place_revision' and new.status='completed' and old.status<>'completed')
 execute function private.place_finished();

create function private.place_legacy_lock() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare item jsonb; mid uuid;
begin
 foreach item in array array[case when tg_op<>'INSERT' then to_jsonb(old) end,case when tg_op<>'DELETE' then to_jsonb(new) end] loop
  if item is null then continue;end if;
  if item?'map_id' then mid:=(item->>'map_id')::uuid;
  else select map_id into mid from public.campaign_combat_scenes where id=(item->>'scene_id')::uuid;end if;
  if mid is not null and exists(select from private.place_maps where map_id=mid and enabled) then
   raise exception 'Kartan redigeras nu under Platser i Kartakademin. Den äldre uppställningen är skrivskyddad.';end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $fn$;
declare rel text;
begin
 foreach rel in array array['public.campaign_combat_scenes','public.campaign_combat_scene_combatants',
  'public.campaign_combat_scene_characters','public.campaign_combat_scene_hexes','public.campaign_combat_scene_npcs',
  'public.campaign_combat_scene_monsters','private.adventure_battle_preparations'] loop
  execute format('create trigger place_legacy_lock before insert or update or delete on %s for each row execute function private.place_legacy_lock()',rel);
 end loop;
end;

create function private.place_start_guard() returns trigger
language plpgsql security definer set search_path='' as $fn$
begin
 if exists(select from private.place_maps where map_id=new.map_id and enabled) and not (coalesce(new.settings,'{}')?'place_revision') then
  raise exception 'Starta striden från den aktiva kartan i Äventyrsvyn.';end if;
 return new;
end $fn$;
create trigger place_start_guard before insert on public.combat_instances for each row execute function private.place_start_guard();

revoke all on function private.place_cells(int,int,jsonb),private.place_position_guard(),private.place_name(uuid,text,uuid),
 private.place_import(public.campaign_maps,uuid),private.place_errors(public.campaign_maps,jsonb),private.place_previous(public.campaign_maps),
 private.place_start_map(public.campaign_maps,private.place_maps,uuid,boolean),
 private.place_travel(public.campaign_maps,private.place_maps,uuid,uuid,boolean),
 private.place_actor_changed(),private.place_finished(),private.place_legacy_lock(),private.place_start_guard() from public,anon,authenticated;
revoke all on function public.place_map_editor(uuid,uuid,text,jsonb),public.play_place_encounter(uuid,uuid,int,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.place_map_editor(uuid,uuid,text,jsonb),public.play_place_encounter(uuid,uuid,int,jsonb,jsonb) to authenticated;
-- The normal undo snapshot includes even unrevealed figures. Keep the two
-- snapshots off the member-readable combat row. Only the GM restores them.
create table private.place_undo (
 fight uuid primary key references public.combat_instances(id) on delete cascade, snapshots jsonb not null
);
revoke all on private.place_undo from public,anon,authenticated;
create function private.place_keep_undo() returns trigger language plpgsql security definer set search_path='' as $fn$
declare data_ jsonb:='{}'; k text;
begin
 foreach k in array array['turn_undo_current','turn_undo_last'] loop
  if new.settings?k then data_:=data_||jsonb_build_object(k,new.settings->k);end if;
 end loop;
 if data_<>'{}' then
  insert into private.place_undo values(new.id,data_) on conflict(fight) do update
   set snapshots=private.place_undo.snapshots||excluded.snapshots;
  new.settings:=(new.settings-array['turn_undo_current','turn_undo_last'])||jsonb_build_object('place_undo_version',gen_random_uuid());
 else
  new.settings:=new.settings||jsonb_build_object('place_undo_version',old.settings->'place_undo_version');
 end if;
 return new;
end $fn$;
create trigger place_keep_undo before update of settings on public.combat_instances
 for each row when (old.settings?'place_revision') execute function private.place_keep_undo();
create function public.read_place_undo(p_fight uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 select u.snapshots from private.place_undo u join public.combat_instances i on i.id=u.fight
 where i.id=p_fight and (private.is_campaign_gm(i.campaign_id) or private.is_admin())
$fn$;
revoke all on function private.place_keep_undo(),public.read_place_undo(uuid) from public,anon,authenticated;
grant execute on function public.read_place_undo(uuid) to authenticated;

-- Existing SELECT policy permits even hidden allies on older boards. For
-- place encounters, the GM's hidden flag applies to every side.
create function private.place_hidden_allowed(c uuid,f uuid) returns boolean language sql stable security definer set search_path='' as $fn$
 select private.is_campaign_gm(c) or private.is_admin() or not exists(
  select from public.combat_instances where id=f and campaign_id=c and settings?'place_revision')
$fn$;
revoke all on function private.place_hidden_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function private.place_hidden_allowed(uuid,uuid) to authenticated;
create policy place_hidden_actors on public.combatants as restrictive for select to authenticated
 using (visible_to_players or private.place_hidden_allowed(campaign_id,combat_id));
end $install$;
