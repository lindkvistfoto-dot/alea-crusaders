-- Magi p.16. Minutes use the existing GM-controlled duration, never a wall clock.
insert into public.rule_effects(code,name,description,polarity,category,stacking,modifiers,active,target_type,duration_unit,expiration_condition)
values ('spell_jordvag','JORDVÄG','Beröring. S × 1 minuter. Högst tre steg per SR genom icke-magisk fast materia utom järn och bly. Buren utrustning följer med.',
 'positive','magic','refresh','{"type":"earth_passage"}',true,'combatant','minute','manual');

-- One negative flag per solid. No conversion job and no material catalogue.
alter table public.campaign_map_objects add column earth_blocked boolean not null default false;

-- Match the existing object snapshot, duplicate and edit operations. Preserve
-- their permission checks as well as local changes outside these fragments.
do $objects$
declare src text=pg_get_functiondef('public.edit_living_map_object(uuid,boolean,text,uuid,jsonb)'::regprocedure);
begin
 if array_length(string_to_array(src,'movement_blocking,light_blocking,shadow_casting,created_at'),1)<>3
    or strpos(src,'locked,player_visible,max_bep,current_bep,movement_blocking,light_blocking,shadow_casting)')=0
    or strpos(src,'obj.light_blocking,obj.shadow_casting)')=0
    or strpos(src,'movement_blocking=coalesce(')=0 then raise exception 'Unexpected living object editor';end if;
 src=replace(src,'movement_blocking,light_blocking,shadow_casting,created_at',
                 'movement_blocking,light_blocking,shadow_casting,earth_blocked,created_at');
 src=replace(src,'locked,player_visible,max_bep,current_bep,movement_blocking,light_blocking,shadow_casting)',
                 'locked,player_visible,max_bep,current_bep,movement_blocking,light_blocking,shadow_casting,earth_blocked)');
 src=replace(src,'obj.light_blocking,obj.shadow_casting)','obj.light_blocking,obj.shadow_casting,obj.earth_blocked)');
 execute replace(src,'movement_blocking=coalesce(',
   $patch$earth_blocked=coalesce((p_values->>'earth_blocked')::boolean,earth_blocked),movement_blocking=coalesce($patch$);
end $objects$;

-- Reuse the installed map compiler and raster traversal. The hard layer keeps
-- every protected segment and rectangle, even underneath a passable wall.
-- Missing floor is never itself evidence of a wall. Only pixels physically
-- covered by a closed solid can fill a hole in the floor mask for this spell.
do $ground$
declare src text=pg_get_functiondef('private.air_ground_for(public.campaign_maps)'::regprocedure);
begin
 if strpos(src,'FUNCTION private.air_ground_for(')=0 or strpos(src,'where shape->''movement''=''true''')=0
    or strpos(src,'and o.movement_blocking and w>0')=0 then raise exception 'Unexpected terrain compiler';end if;
 src=replace(src,'FUNCTION private.air_ground_for(','FUNCTION private.jord_barriers(');
 src=replace(src,'where shape->''movement''=''true''',
  $patch$where shape->'movement'='true' and coalesce(shape->'earthBlocked','false'::jsonb)<>'false'::jsonb$patch$);
 execute replace(src,'and o.movement_blocking and w>0','and o.movement_blocking and o.earth_blocked and w>0');
 src=pg_get_functiondef('private.air_edge(private.air_ground,int,int,int,int)'::regprocedure);
 if strpos(src,'FUNCTION private.air_edge(g private.air_ground,')=0 or
    strpos(src,'if not g.pixels @> int4range')=0 or strpos(src,'iy*g.mw+floor(greatest(x0,x1)/dx)::int+1,''[)'') then')=0
    then raise exception 'Unexpected floor scan';end if;
 src=replace(src,'FUNCTION private.air_edge(g private.air_ground,',
                 'FUNCTION private.jord_floor(solids polygon[], g private.air_ground,');
 execute replace(src,'iy*g.mw+floor(greatest(x0,x1)/dx)::int+1,''[)'') then',
 $patch$iy*g.mw+floor(greatest(x0,x1)/dx)::int+1,'[)') and exists(
    select from generate_series(floor(least(x0,x1)/dx)::int,floor(greatest(x0,x1)/dx)::int) ix
    where not g.pixels @> (iy*g.mw+ix)
      and not exists(select from unnest(solids) poly where poly @> point((ix+.5)*dx,(iy+.5)*dy))
 ) then$patch$);
end $ground$;

create function private.jord_active(c public.combatants,sr int) returns boolean
language sql stable set search_path='' as $$
 select exists(select from public.combatant_effects e join public.rule_effects d on d.id=e.effect_id
   where e.combat_id=c.combat_id and e.combatant_id=c.id and d.code='spell_jordvag' and d.active
   and e.status='active' and e.applied_round<=sr and (e.expires_round is null or e.expires_round>=sr)
   and (e.expires_at is null or e.expires_at>clock_timestamp()))
$$;
create function private.jord_used(c public.combatants,sr int) returns int
language sql immutable set search_path='' as $$
 select case when (c.state#>>'{jordvag,round}')::int=sr then greatest(0,(c.state#>>'{jordvag,used}')::int) else 0 end
$$;
create function private.jord_wall(note text) returns boolean language sql immutable set search_path='' as $$
 select lower(trim(coalesce(note,''))) in ('wall','mur','vägg')
$$;

create type private.jord_grid as (normal private.air_ground, hard private.air_ground,walls text[],stops text[]);
create function private.jord_grid_for(m public.campaign_maps,c public.combatants) returns private.jord_grid
language plpgsql stable set search_path='' as $$
declare walls text[];stops text[];
begin
 select array_agg(q||','||r) filter(where private.jord_wall(notes)),
   array_agg(q||','||r) filter(where not private.jord_wall(notes) and
    (coalesce(notes,'') ~* '(^|[[:space:],;|])(wall|vägg|mur)($|[[:space:],;|])'
     or (movement_mode='blocked' and not private.air_tile(notes))))
 into walls,stops from public.combat_hexes where combat_id=c.combat_id;
 return (private.air_ground_for(m),private.jord_barriers(m),coalesce(walls,'{}'),coalesce(stops,'{}'));
end $$;

-- Bits: 1 = this edge consumes a step, 2/4 = start/end in solid matter.
-- Costs apply to entry, interior, exit and crossing a thin wall. A single
-- step never counts twice, even if several layers or footprint cells overlap.
create function private.jord_edge(g private.jord_grid,x int,y int,nx int,ny int)
returns int language plpgsql immutable set search_path='' as $$
declare a boolean; b boolean;
begin
 if (nx||','||ny)=any(g.stops) or (x||','||y)=any(g.stops)
    or not private.jord_floor((g.normal).solid,g.hard,x,y,nx,ny) then return null;end if;
 a=(x||','||y)=any(g.walls) or not private.air_edge(g.normal,x,y,x,y);
 b=(nx||','||ny)=any(g.walls) or not private.air_edge(g.normal,nx,ny,nx,ny);
 if not a and not b and private.air_edge(g.normal,x,y,nx,ny) then return 0;end if;
 return 1+2*a::int+4*b::int;
end $$;

-- Both clients plan on exactly these edges. Owners see only discovered
-- segments; neither private geometry nor object notes are returned.
create function public.adventure_jordvag_edges(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.combatants; i public.combat_instances; m public.campaign_maps;
 g private.jord_grid; radius int; result jsonb; gm boolean;
begin
 select * into strict c from public.combatants where id=p_actor;
 select * into strict i from public.combat_instances where id=c.combat_id and campaign_id=c.campaign_id
  and active_actor_id=c.id and status='active' and phase='movement' and settings->>'origin'='adventure';
 gm=coalesce(private.is_admin() or private.is_campaign_gm(i.campaign_id),false);
 if not gm and (private.adventure_live_access(i.id) is not true or not exists(
   select from private.turn_roster(i.id,auth.uid()) t where t.id=c.id and t.owned))
  then raise exception 'Inte din tur.' using errcode='42501';end if;
 if not private.jord_active(c,i.round_number) then raise exception 'Jordväg är inte aktiv.';end if;
 select * into strict m from public.campaign_maps where id=i.map_id and campaign_id=i.campaign_id and (gm or player_visible);
 g=private.jord_grid_for(m,c);
 radius=least(160,ceil(coalesce(c.movement_remaining,c.movement_max))::int)+2;
 with neighbours as (
   select x,y,x+u nx,y+v ny from generate_series(c.q-radius,c.q+radius) x
   cross join generate_series(c.r-radius,c.r+radius) y
   cross join (values(1,0),(0,1),(1,-1)) d(u,v)
   where abs(x+y-c.q-c.r)<=radius
 ), edges as materialized (
   select *,private.jord_edge(g,x,y,nx,ny) flags from neighbours
   where private.jord_floor((g.normal).solid,g.hard,x,y,x,y)
 )
 select coalesce(jsonb_agg(jsonb_build_array(x,y,nx,ny,flags>0,(flags&2)>0,(flags&4)>0)),'[]')
 into result from edges where flags is not null and (gm or m.fully_revealed or
    private.adventure_trail_visible(m.id,m.campaign_id,jsonb_build_array(jsonb_build_array(x,y),jsonb_build_array(nx,ny))));
 return jsonb_build_object('id',c.id,'q',c.q,'r',c.r,'round',i.round_number,
  'remaining',greatest(0,3-private.jord_used(c,i.round_number)),'edges',result);
end $$;
revoke all on function public.adventure_jordvag_edges(uuid) from public,anon;
grant execute on function public.adventure_jordvag_edges(uuid) to authenticated;

-- Called with the actor locked. Keep HAJ's adjacency, normal budget, fear,
-- occupancy, area triggers, interruption and turn checks in the same RPC.
create function private.jord_path(m public.campaign_maps,f public.adventure_map_figures,c public.combatants,
 sr int,route jsonb) returns int[] language plpgsql set search_path='' as $$
declare board jsonb; g private.jord_grid; d record; h jsonb; x int; y int; nx int; ny int; n int;
 flags int[]; bits int; used int;
begin
 if jsonb_array_length(route) not between 1 and 160 then raise exception 'Ogiltig väg.';end if;
 perform 1 from public.combatant_effects e join public.rule_effects r on r.id=e.effect_id
   where e.combat_id=c.combat_id and e.combatant_id=c.id and e.status='active'
   and r.code='spell_jordvag' for share of e,r;
 if not private.jord_active(c,sr) then
   if c.state#>>'{jordvag,inside}'='true' then raise exception 'Jordväg har upphört i väggen. SL avgör.';end if;
   perform private.icarus_path(m,f,c,route);
   return null;
 end if;
 if f.id is not null then
   perform pg_advisory_xact_lock(hashtextextended(m.id::text,42));
   select published into board from private.place_maps where map_id=m.id and enabled;
 end if;
 g=private.jord_grid_for(m,c);
 flags=array_fill(0,array[jsonb_array_length(route)]);
 for d in select * from public.alea_footprint_cells(0,0,public.alea_footprint_shape(c.state,c.name_snapshot),
   coalesce((c.state->'footprint'->>'facing')::int,0))
   union select * from private.place_cells(0,0,f.footprint) where f.id is not null loop
  x=c.q+d.q;y=c.r+d.r;n=0;
  for h in select value from jsonb_array_elements(route) loop
   nx=(h->>0)::int+d.q;ny=(h->>1)::int+d.r;n=n+1;
   if abs(nx-x)+abs(ny-y)+abs(nx-x+ny-y)<>2 then raise exception 'Ogiltigt steg.';end if;
   bits=private.jord_edge(g,x,y,nx,ny);
   if bits is null or (f.id is not null and (
      exists(select from public.adventure_map_figures a cross join lateral private.place_cells(a.q,a.r,a.footprint) b
       where a.map_id=m.id and a.session_id=f.session_id and a.id<>f.id and (b.q,b.r)=(nx,ny))
      or exists(select from jsonb_array_elements(board->'terrain') t
       where (t->>'q',t->>'r')=(nx::text,ny::text) and t->>'movement_mode'='blocked'
        and not ((private.jord_wall(t->>'notes') and (nx||','||ny)=any(g.walls)) or
          (n<jsonb_array_length(route) and private.air_tile(t->>'notes') and exists(
           select from public.combat_hexes a where a.combat_id=c.combat_id and (a.q,a.r)=(nx,ny)
            and a.movement_mode='blocked' and a.notes=t->>'notes'))))))
     then raise exception 'Färdvägen är blockerad.';end if;
   flags[n]=flags[n]|bits;
   x=nx;y=ny;
  end loop;
 end loop;
 select count(*) into used from unnest(flags) v where v>0;
 if used+private.jord_used(c,sr)>3 then raise exception 'Jordväg medger högst tre steg genom materia per SR.';end if;
 return flags;
end $$;
revoke all on function private.jord_barriers(public.campaign_maps),
 private.jord_floor(polygon[],private.air_ground,int,int,int,int),
 private.jord_active(public.combatants,int),private.jord_used(public.combatants,int),private.jord_wall(text),
 private.jord_grid_for(public.campaign_maps,public.combatants),private.jord_edge(private.jord_grid,int,int,int,int),
 private.jord_path(public.campaign_maps,public.adventure_map_figures,public.combatants,int,jsonb)
 from public,anon,authenticated;

-- No coordinate trail is stored in the visible actor or sent over the shared
-- move channel. Save just the budget and a cue for the local entrance/exit.
create function private.jord_finish(c public.combatants,sr int,flags int[],taken int)
returns void language plpgsql set search_path='' as $$
declare used int; crossing int;
begin
 if taken is null or taken<1 or taken>cardinality(flags) or not private.jord_active(c,sr)
   or not exists(select from public.combat_instances where id=c.combat_id and round_number=sr)
 then raise exception 'Jordväg eller rundan ändrades. Planera om.';end if;
 select count(*) into crossing from unnest(flags[1:taken]) v where v>0;
 if crossing=0 and c.state#>>'{jordvag,inside}' is distinct from 'true' then return;end if;
 used=private.jord_used(c,sr)+crossing;
 update public.combatants set state=coalesce(state,'{}')||jsonb_build_object('jordvag',
    jsonb_build_object('round',sr,'used',used,'inside',(flags[taken]&4)>0,'cue',gen_random_uuid()))
  where id=c.id;
 perform private.adventure_notify(c.combat_id,true);
end $$;
revoke all on function private.jord_finish(public.combatants,int,int[],int) from public,anon,authenticated;

-- Keep the existing RPC and its security mode. Only the server can set the
-- transaction-local markers after validating the full footprint. An unrelated
-- GM placement, direct HAJ invocation or normal walk still uses all guards.
do $integration$
declare change record;src text;
begin
 for change in select * from (values
 ('private.icarus_step(public.combatants,integer,integer,integer,boolean)',
  '  if obj=''blocked'' or area_hard',
  $new$  if current_setting('alea.jord_actor',true)=c.id::text and private.jord_wall(tile.notes) then
    tile.notes=null;tile.movement_mode='free';
  end if;
  if obj='blocked' or area_hard$new$),
 ('private.validate_adventure_figure()',
  '  mask := board.config->''freeSight'';',
  $new$  if tg_op='UPDATE' and current_setting('alea.jord_figure',true)=new.id::text
    and current_setting('alea.hex_move_object',true)=new.id::text then return new;end if;
  mask := board.config->'freeSight';$new$),
 ('private.place_position_guard()',
  'begin',
  $new$begin
 if tg_op='UPDATE' and current_setting('alea.jord_figure',true)=new.id::text
   and current_setting('alea.hex_move_object',true)=new.id::text
   and new.footprint is not distinct from old.footprint then return new;end if;$new$),
 ('public.haj_move_combatant(uuid,integer,integer,numeric,jsonb)',
  '''interrupted'',v_index<v_step_count','''interrupted'',v_index<v_step_count,''steps_taken'',v_index'),
 ('public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)',
  'route jsonb; result jsonb;', 'route jsonb; result jsonb; earth int[];'),
 ('public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)',
  'perform private.icarus_path(m,f,c,route);',
  $new$earth=private.jord_path(m,f,c,i.round_number,route);
  if 0<any(earth) then
    perform set_config('alea.jord_actor',c.id::text,true);
    perform set_config('alea.jord_figure',coalesce(f.id::text,''),true);
  end if;$new$),
 ('public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)',
  '  select jsonb_agg(jsonb_build_array((h->>0)::int',
  $new$  if earth is not null then
    perform set_config('alea.jord_actor','',true);
    perform set_config('alea.jord_figure','',true);
    perform private.jord_finish(c,i.round_number,earth,(result->>'steps_taken')::int);
    if 0<any(earth)
       or c.state#>>'{jordvag,inside}'='true' then return result;end if;
  end if;
  select jsonb_agg(jsonb_build_array((h->>0)::int$new$),
 ('private.icarus_changed()', $old$in ('flight','air_passage')$old$, $new$in ('flight','air_passage','earth_passage')$new$)
 ) changes(signature,needle,replacement)
 loop
  src=pg_get_functiondef(change.signature::regprocedure);
  if array_length(string_to_array(src,change.needle),1)<>2 then
   raise exception 'Unexpected definition of %',change.signature;
  end if;
  execute replace(src,change.needle,change.replacement);
 end loop;
end $integration$;

-- Restrict both normal PostgREST reads and the invoker board/figure RPCs.
-- turn_roster remains the authority for control including summoned creatures.
-- No new permissive policy, no changes to discovery, targeting or GM roles.
create function private.jord_viewer(fight uuid,actor uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.combatants a where a.id=actor and a.combat_id=fight
  and (private.is_admin() or private.is_campaign_gm(a.campaign_id) or exists(
    select from private.turn_roster(fight,auth.uid()) t where t.id=actor and t.owned)))
$$;
create function private.jord_figure_visible(fig uuid,game uuid,board uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select from public.combatants a join public.combat_instances i on i.id=a.combat_id
  where a.source_instance_key=fig::text and i.session_id=game and i.map_id=board
   and i.status in ('active','paused') and i.settings->>'position_scope' is distinct from 'battle'
   and a.state#>>'{jordvag,inside}'='true' and not private.jord_viewer(a.combat_id,a.id))
$$;
revoke all on function private.jord_viewer(uuid,uuid),private.jord_figure_visible(uuid,uuid,uuid) from public,anon;
grant execute on function private.jord_viewer(uuid,uuid),private.jord_figure_visible(uuid,uuid,uuid) to authenticated;
create index combatants_jord_inside on public.combatants(source_instance_key) where state#>>'{jordvag,inside}'='true';
create policy jordvag_observer on public.combatants as restrictive for select to authenticated
 using (state#>>'{jordvag,inside}' is distinct from 'true' or private.jord_viewer(combat_id,id));
create policy jordvag_map_observer on public.adventure_map_figures as restrictive for select to authenticated
 using (private.jord_figure_visible(id,session_id,map_id));

-- The text does not assign damage or an exit on expiry. An explicit placement
-- by the GM may resolve this one case. Validate the entire destination, with
-- the usual figure guards still enabled, without tracing a walk from the wall.
create function public.resolve_jordvag(p_actor uuid,p_q int,p_r int) returns void
language plpgsql security definer set search_path='' as $$
declare c public.combatants; i public.combat_instances; m public.campaign_maps; f public.adventure_map_figures;
begin
 select * into strict c from public.combatants where id=p_actor for update;
 if (private.is_campaign_gm(c.campaign_id) or private.is_admin()) is not true then
  raise exception 'Endast SL får placera figuren.' using errcode='42501';
 end if;
 select * into strict i from public.combat_instances where id=c.combat_id and campaign_id=c.campaign_id
  and settings->>'origin'='adventure' and status='active' for update;
 if c.state#>>'{jordvag,inside}' is distinct from 'true' or private.jord_active(c,i.round_number)
    or c.status in ('removed','dead') or c.state->>'in_reserve'='true' or p_q is null or p_r is null
    or (p_q,p_r)=(c.q,c.r) then raise exception 'Placering efter avslutad Jordväg är inte aktuell.';end if;
 select * into strict m from public.campaign_maps where id=i.map_id and campaign_id=c.campaign_id;
 if i.settings->>'position_scope' is distinct from 'battle' and c.source_instance_key not like 'summon:%' then
  select * into strict f from public.adventure_map_figures where id=c.source_instance_key::uuid
   and map_id=i.map_id and session_id=i.session_id and campaign_id=i.campaign_id and (q,r)=(c.q,c.r) for update;
 end if;
 perform private.icarus_step(c,i.round_number,p_q,p_r,false);
 c.q=p_q;c.r=p_r;
 perform private.icarus_path(m,f,c,jsonb_build_array(jsonb_build_array(p_q,p_r)));
 perform set_config('alea.adventure_path_actor',c.id::text,true);
 update public.combatants set q=p_q,r=p_r,updated_at=clock_timestamp(),
  state=jsonb_set(state,'{jordvag}',(state->'jordvag')||jsonb_build_object('inside',false,'cue',gen_random_uuid()))
  where id=c.id;
 perform set_config('alea.adventure_path_actor','',true);
 update public.combat_instances set updated_at=clock_timestamp() where id=i.id;
 perform private.adventure_notify(c.combat_id,true);
end $$;
revoke all on function public.resolve_jordvag(uuid,int,int) from public,anon;
grant execute on function public.resolve_jordvag(uuid,int,int) to authenticated;
