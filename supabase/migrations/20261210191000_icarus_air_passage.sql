-- Luftväg grants movement only. Existing Flyga keeps ÖRN's sight and melee rules.
insert into public.rule_effects(code,name,description,polarity,category,stacking,modifiers,active,target_type,duration_unit,expiration_condition)
values ('spell_luftvag','LUFTVÄG','Luftburen. Kan passera märkta golvhinder och tak med fri höjd. Kräver giltig sluthex.',
 'positive','magic','refresh','{"type":"air_passage"}',true,'combatant','round','duration')
on conflict (code) do nothing;

-- Positive clearance belongs to a single blocked terrain tile. Unknown notes
-- (including mixed wall tags) never open it. All other layers still apply.
create function private.air_tile(note text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(note in ('air-floor','air-roof'),false)
$$;

-- Compile the existing Kartakademin mask and object edges once per batch.
-- Both projected neighbour edges and the committed route use these tests.
create type private.air_ground as (
 w int,h int,ppm float8,edges lseg[],solid polygon[],mw int,mh int,pixels int4multirange
);
create function private.air_ground_for(m public.campaign_maps) returns private.air_ground
language plpgsql stable set search_path='' as $$
declare config jsonb; mask jsonb; ppm float8; edges lseg[]; solid polygon[];
 mw int; mh int; free_pixels int4multirange;
begin
 select configuration into config from public.campaign_map_academy where map_id=m.id;
 ppm=coalesce((config->>'pixelsPerMeter')::float8,(to_jsonb(m)->>'pixels_per_meter')::float8,m.height/45.0);

 with outlines as (
  select array(select point((p->>0)::float8,(p->>1)::float8) from jsonb_array_elements(shape->'points') p) pts,
   (shape->>'closed')::boolean closed from jsonb_array_elements(config->'geometry') shape where shape->'movement'='true'
  union all
  select array(select point(o.x+u*w*cos(rad)-v*h*sin(rad),o.y+u*w*sin(rad)+v*h*cos(rad))
    from (values (-1,-1),(1,-1),(1,1),(-1,1)) corners(u,v)),true
  from public.campaign_map_objects o join public.arcane_object_definitions d on d.id=o.object_definition_id
  cross join lateral (select d.width_m*o.scale_factor*ppm/2 w,d.depth_m*o.scale_factor*ppm/2 h,radians(o.rotation::float8) rad) sizes
  where o.map_id=m.id and o.live=(m.objects_initialized_at is not null) and o.movement_blocking and w>0 and h>0
 )
 select array(select lseg(pts[i],pts[1+i%cardinality(pts)]) from outlines,
    generate_series(1,cardinality(pts)-case when closed then 0 else 1 end) i),
   array(select ('('||array_to_string(pts,',')||')')::polygon from outlines where closed and cardinality(pts)>=3)
 into edges,solid;
 mask=config->'freeSight';
 if jsonb_array_length(mask->'runs')>0 then
   mw=(mask->>'width')::int;mh=(mask->>'height')::int;
   select range_agg(int4range((r->>0)::int,(r->>0)::int+(r->>1)::int,'[)')) into free_pixels from jsonb_array_elements(mask->'runs') r;
 end if;

 return (m.width,m.height,ppm,edges,solid,mw,mh,free_pixels);
end $$;

create function private.air_edge(g private.air_ground,q int,r int,nq int,nr int)
returns boolean language plpgsql immutable set search_path='' as $$
declare width_px float8=sqrt(3::float8)*g.ppm; pitch float8=1.5*g.ppm;
 a point=point(width_px*(q+r/2.0),pitch*r); b point=point(width_px*(nq+nr/2.0),pitch*nr);
 edge lseg=lseg(a,b); iy int; dx float8=g.w::float8/g.mw; dy float8=g.h::float8/g.mh;
begin
   if b[0]-width_px/2<0 or b[0]+width_px/2>g.w or b[1]-g.ppm<0 or b[1]+g.ppm>g.h or
      exists(select from unnest(g.edges) e where (edge <-> e)=0) or exists(select from unnest(g.solid) poly where poly @> b)
      then return false; end if;
   if g.pixels is not null then
     -- Enumerate intersected scan lines, then only the narrow X span of this segment within that line.
     for iy in floor(least(a[1],b[1])/dy)::int..floor(greatest(a[1],b[1])/dy)::int loop
       declare t0 float8=0; t1 float8=1; x0 float8; x1 float8; first_t float8; last_t float8;
       begin
         if b[1]<>a[1] then
           t0=(iy*dy-a[1])/(b[1]-a[1]);t1=((iy+1)*dy-a[1])/(b[1]-a[1]);
         end if;
         first_t=greatest(0,least(t0,t1));last_t=least(1,greatest(t0,t1));
         x0=a[0]+first_t*(b[0]-a[0]);x1=a[0]+last_t*(b[0]-a[0]);
         if not g.pixels @> int4range(iy*g.mw+floor(least(x0,x1)/dx)::int,iy*g.mw+floor(greatest(x0,x1)/dx)::int+1,'[)') then
           return false; end if;
       end;
     end loop;
   end if;

 return true;
end $$;

-- Project only allowed steps for the current owner's discovered map. No
-- geometry, object identifiers, undiscovered positions or hidden roster.
create function public.adventure_movement_edges(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.combatants; i public.combat_instances; m public.campaign_maps; g private.air_ground;
 radius int; result jsonb;
begin
 select * into strict c from public.combatants where id=p_actor;
 select * into strict i from public.combat_instances where id=c.combat_id and campaign_id=c.campaign_id
  and active_actor_id=c.id and status='active' and phase='movement' and settings->>'origin'='adventure';
 if private.adventure_live_access(i.id) is not true or not exists(select from private.turn_roster(i.id,auth.uid()) t where t.id=c.id and t.owned)
  then raise exception 'Inte din tur.' using errcode='42501';end if;
 select * into strict m from public.campaign_maps where id=i.map_id and campaign_id=i.campaign_id and player_visible;
 g=private.air_ground_for(m);
 radius=least(160,ceil(coalesce(c.movement_remaining,c.movement_max))::int)+2;
 -- Match the existing player command gate, including thin undiscovered
 -- rooms between two visible centres. Do not expand exploration rights.
 with neighbours as (
   select x,y,x+u nx,y+v ny from generate_series(c.q-radius,c.q+radius) x
   cross join generate_series(c.r-radius,c.r+radius) y
   cross join (values(1,0),(0,1),(1,-1)) d(u,v)
   where abs(x+y-c.q-c.r)<=radius
 )
 select coalesce(jsonb_agg(jsonb_build_array(x,y,nx,ny)),'[]') into result from neighbours
 where private.air_edge(g,x,y,x,y) and private.air_edge(g,x,y,nx,ny)
 and (m.fully_revealed or private.adventure_trail_visible(m.id,m.campaign_id,
      jsonb_build_array(jsonb_build_array(x,y),jsonb_build_array(nx,ny))));
 return result;
end $$;
revoke all on function public.adventure_movement_edges(uuid) from public,anon;
grant execute on function public.adventure_movement_edges(uuid) to authenticated;

-- An object can span several rotated cells. It cannot inherit clearance
-- from a roof underneath it.
create function private.icarus_objects(f uuid) returns table(q int,r int,mode text)
language sql stable set search_path='' as $$
 with recursive cells(x,y,u,v,n,kind) as (
  select o.q,o.r,(p->>'q')::int,(p->>'r')::int,o.rotation::int,coalesce(o.properties->>'movement_mode','blocked')
  from public.combat_battlefield_objects o cross join lateral jsonb_array_elements(o.footprint) p
  where o.combat_id=f
  union all select x,y,-v,u+v,n-1,kind from cells where n>0
 )
 select x+u,y+v,kind from cells where n=0
$$;

-- Check the complete footprint at each step. The transaction still applies
-- the ordinary HAJ damage, fear, movement budget and turn checks.
create function private.icarus_step(c public.combatants,round_no int,x int,y int,transit boolean)
returns int language plpgsql stable set search_path='' as $$
declare fp record; tile public.combat_hexes; obj text; difficult boolean=false; area_hard boolean; area_slow boolean;
begin
 for fp in select * from public.alea_footprint_cells(x,y,public.alea_footprint_shape(c.state,c.name_snapshot),
   coalesce((c.state->'footprint'->>'facing')::int,0)) loop
  select * into tile from public.combat_hexes h where h.combat_id=c.combat_id and h.q=fp.q and h.r=fp.r;
  select case when bool_or(o.mode='blocked') then 'blocked' when bool_or(o.mode='difficult') then 'difficult'
   when count(*)>0 then 'free' end into obj from private.icarus_objects(c.combat_id) o where o.q=fp.q and o.r=fp.r;
  select bool_or(d.modifiers->>'movement_mode'='blocked'),bool_or(d.modifiers->>'movement_mode'='difficult')
   into area_hard,area_slow from public.combat_area_effects a join public.rule_effects d on d.id=a.effect_id
   where a.combat_id=c.combat_id and a.status='active' and d.active and d.modifiers->>'type'='area_terrain'
   and a.applied_round<=round_no and (a.expires_round is null or a.expires_round>=round_no)
   and (abs(fp.q-a.center_q)+abs(fp.r-a.center_r)+abs(fp.q-a.center_q+fp.r-a.center_r))/2<=a.radius;
  if obj='blocked' or area_hard or coalesce(tile.notes,'') ~* '(^|[[:space:],;|])(wall|vägg|mur)($|[[:space:],;|])'
   or (tile.movement_mode='blocked' and not (transit and obj is null and private.air_tile(tile.notes)))
   or exists(select from public.combatants other cross join lateral public.alea_footprint_cells(
     other.q,other.r,public.alea_footprint_shape(other.state,other.name_snapshot),
     coalesce((other.state->'footprint'->>'facing')::int,0)) pos
     where other.combat_id=c.combat_id and other.id<>c.id and other.status<>'removed' and pos.q=fp.q and pos.r=fp.r)
   then raise exception 'Färdvägen är blockerad.';end if;
  difficult=difficult or coalesce(area_slow,false) or coalesce(tile.movement_mode='difficult',false) or coalesce(obj='difficult',false);
 end loop;
 return case when difficult then 2 else 1 end;
end $$;

-- Validate each offset against solid geometry and other placed figures.
-- The combat snapshot must agree with the published map about clearance.
create function private.icarus_path(m public.campaign_maps,f public.adventure_map_figures,c public.combatants,route jsonb)
returns void language plpgsql set search_path='' as $$
declare board jsonb; g private.air_ground; d record; h jsonb; x int; y int; nx int; ny int; n int;
begin
 if jsonb_array_length(route) not between 1 and 160 then raise exception 'Ogiltig väg.';end if;
 select published into board from private.place_maps where map_id=m.id and enabled;
 g=private.air_ground_for(m);
 for d in select * from public.alea_footprint_cells(0,0,public.alea_footprint_shape(c.state,c.name_snapshot),
    coalesce((c.state->'footprint'->>'facing')::int,0)) loop
  x=c.q+d.q;y=c.r+d.r;n=0;
  for h in select value from jsonb_array_elements(route) loop
   nx=(h->>0)::int+d.q;ny=(h->>1)::int+d.r;n=n+1;
   if not private.air_edge(g,x,y,nx,ny)
    or (board is not null and f.id is not null and (
      exists(select from public.adventure_map_figures a cross join lateral private.place_cells(a.q,a.r,a.footprint) b
       where a.map_id=m.id and a.session_id=f.session_id and a.id<>f.id and (b.q,b.r)=(nx,ny))
      or exists(select from jsonb_array_elements(board->'terrain') t
       where (t->>'q',t->>'r')=(nx::text,ny::text) and t->>'movement_mode'='blocked'
        and not (n<jsonb_array_length(route) and private.air_tile(t->>'notes') and exists(
         select from public.combat_hexes a where a.combat_id=c.combat_id and (a.q,a.r)=(nx,ny)
          and a.movement_mode='blocked' and a.notes=t->>'notes')))))
    then raise exception 'Färdvägen är blockerad.';end if;
   x=nx;y=ny;
  end loop;
 end loop;
end $$;
revoke all on function private.air_tile(text),private.air_ground_for(public.campaign_maps),
 private.air_edge(private.air_ground,int,int,int,int),private.icarus_objects(uuid),
 private.icarus_step(public.combatants,int,int,int,boolean),
 private.icarus_path(public.campaign_maps,public.adventure_map_figures,public.combatants,jsonb)
 from public,anon,authenticated;

CREATE OR REPLACE FUNCTION "public"."haj_move_combatant"("p_combatant_id" "uuid", "p_from_q" integer, "p_from_r" integer, "p_expected_remaining" numeric, "p_path" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
 v_actor record;v_step jsonb;v_q integer;v_r integer;
 v_q_before integer;v_r_before integer;
 v_cost numeric;v_remaining numeric;v_spent numeric:=0;
 v_piece public.combatants;v_flight boolean;

 v_step_count integer;v_index integer:=0;v_status text;v_current_kp integer;
 v_cond record;v_old_distance integer;v_new_distance integer;
BEGIN
 SELECT c.*,i.active_actor_id AS current_actor,i.phase AS combat_phase,
  i.status AS combat_status,i.round_number AS current_round,i.settings AS fight_settings
 INTO v_actor FROM public.combatants c
 JOIN public.combat_instances i ON i.id=c.combat_id
 WHERE c.id=p_combatant_id FOR UPDATE OF c;
 IF NOT FOUND THEN RAISE EXCEPTION 'Combatant not found'; END IF;
 IF (private.is_admin() OR private.is_campaign_gm(v_actor.campaign_id)) IS NOT TRUE THEN
  RAISE EXCEPTION 'Only the GM can commit combat movement';
 END IF;
 IF v_actor.combat_status<>'active' OR v_actor.combat_phase<>'movement'
    OR v_actor.current_actor IS DISTINCT FROM p_combatant_id
    OR v_actor.status IN ('dead','removed','defeated')
    OR v_actor.q IS DISTINCT FROM p_from_q OR v_actor.r IS DISTINCT FROM p_from_r
    OR v_actor.movement_remaining IS DISTINCT FROM p_expected_remaining
 THEN RAISE EXCEPTION 'Outdated movement state or inactive actor'; END IF;
 IF p_path IS NULL OR jsonb_typeof(p_path)<>'array' THEN RAISE EXCEPTION 'Movement path must be an array'; END IF;
 v_step_count:=jsonb_array_length(p_path);
 IF v_step_count<1 OR v_step_count>160 THEN RAISE EXCEPTION 'Invalid movement path length'; END IF;
 v_q_before:=v_actor.q;v_r_before:=v_actor.r;v_remaining:=v_actor.movement_remaining;
 IF v_actor.fight_settings->>'origin'='adventure' AND current_setting('alea.adventure_path_actor',true) IS DISTINCT FROM p_combatant_id::text THEN
  RAISE EXCEPTION 'Använd äventyrskartans förflyttning.';
 END IF;
 SELECT * INTO STRICT v_piece FROM public.combatants WHERE id=p_combatant_id;
 PERFORM 1 FROM public.combatant_effects e JOIN public.rule_effects d ON d.id=e.effect_id
  WHERE e.combat_id=v_actor.combat_id AND e.combatant_id=p_combatant_id AND e.status='active'
   AND d.modifiers->>'type' IN ('flight','air_passage') FOR SHARE OF e,d;
 -- Take the fight lock after the effects, in the same order as dispelling.
 PERFORM 1 FROM public.combat_instances i WHERE i.id=v_actor.combat_id AND i.status='active'
  AND i.phase='movement' AND i.active_actor_id=p_combatant_id AND i.round_number=v_actor.current_round FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stridsrundan ändrades.';END IF;
 v_flight:=coalesce(v_actor.flying,false) OR EXISTS(
  SELECT 1 FROM public.combatant_effects e JOIN public.rule_effects d ON d.id=e.effect_id
  WHERE e.combat_id=v_actor.combat_id AND e.combatant_id=p_combatant_id
   AND e.status='active' AND e.applied_round<=v_actor.current_round
   AND (e.expires_round IS NULL OR e.expires_round>=v_actor.current_round)
   AND (e.expires_at IS NULL OR e.expires_at>clock_timestamp())
   AND d.active AND (d.modifiers->>'type'='air_passage' OR
    (d.modifiers->>'type'='flight' AND d.modifiers->'ignore_terrain'='true'::jsonb))
 );
 FOR v_step IN SELECT value FROM jsonb_array_elements(p_path)
 LOOP
  IF jsonb_typeof(v_step)<>'object' OR coalesce(v_step->>'q','') !~ '^[-]?[0-9]{1,6}$'
    OR coalesce(v_step->>'r','') !~ '^[-]?[0-9]{1,6}$' THEN
   RAISE EXCEPTION 'Invalid hex step';
  END IF;
  v_q:=(v_step->>'q')::integer;v_r:=(v_step->>'r')::integer;
  IF (abs(v_q-v_q_before)+abs(v_r-v_r_before)+abs(v_q-v_q_before+v_r-v_r_before))<>2 THEN
   RAISE EXCEPTION 'Movement path contains a nonadjacent hex';
  END IF;
  IF v_step ? 'overflight' AND (v_step->>'overflight')::boolean IS DISTINCT FROM v_flight THEN
   RAISE EXCEPTION 'Flygstatus ändrades. Planera om förflyttningen.';
  END IF;
  v_cost:=private.icarus_step(v_piece,v_actor.current_round,v_q,v_r,v_flight AND v_index<v_step_count-1);
  IF v_flight THEN v_cost:=1;END IF;
  FOR v_cond IN
   SELECT d.modifiers->>'type' AS kind,source.q AS source_q,source.r AS source_r
   FROM public.combatant_effects e JOIN public.rule_effects d ON d.id=e.effect_id
   JOIN public.combatants source ON source.id=e.source_combatant_id AND source.combat_id=e.combat_id
   WHERE e.combat_id=v_actor.combat_id AND e.combatant_id=p_combatant_id
    AND e.status='active' AND e.applied_round<=v_actor.current_round
    AND (e.expires_round IS NULL OR e.expires_round>=v_actor.current_round)
    AND (e.expires_at IS NULL OR e.expires_at>clock_timestamp())
    AND d.active AND d.modifiers->>'type' IN ('fear','panic')
  LOOP
   v_old_distance:=(abs(v_q_before-v_cond.source_q)+abs(v_r_before-v_cond.source_r)
     +abs(v_q_before-v_cond.source_q+v_r_before-v_cond.source_r))/2;
   v_new_distance:=(abs(v_q-v_cond.source_q)+abs(v_r-v_cond.source_r)
     +abs(v_q-v_cond.source_q+v_r-v_cond.source_r))/2;
   IF (v_cond.kind='fear' AND v_new_distance<v_old_distance)
     OR (v_cond.kind='panic' AND v_new_distance<=v_old_distance) THEN
    RAISE EXCEPTION 'Fear or panic restricts movement towards the source';
   END IF;
  END LOOP;
  IF v_remaining<v_cost THEN RAISE EXCEPTION 'Not enough remaining movement'; END IF;
  v_remaining:=v_remaining-v_cost;v_spent:=v_spent+v_cost;
  -- Do not publish intermediate map positions as legal stops. Combat triggers
  -- still see each step, including area effects.
  PERFORM set_config('alea.icarus_transit',CASE WHEN v_index<v_step_count-1 THEN p_combatant_id::text ELSE '' END,true);
  UPDATE public.combatants SET q=v_q,r=v_r,movement_remaining=v_remaining,updated_at=now()
  WHERE id=p_combatant_id;
  -- Crossing an area may defeat a character; stop instead of moving a dead unit.
  SELECT status,current_kp INTO v_status,v_current_kp FROM public.combatants WHERE id=p_combatant_id;
  v_q_before:=v_q;v_r_before:=v_r;v_index:=v_index+1;
  IF v_status IN ('dead','removed','defeated') THEN
   IF v_index<v_step_count THEN
    -- No rule for forced landing on an invalid tile. Reject atomically.
    PERFORM private.icarus_step(v_piece,v_actor.current_round,v_q,v_r,false);
    PERFORM set_config('alea.icarus_transit','',true);
   END IF;
   EXIT;
  END IF;
 END LOOP;
 IF v_index=v_step_count AND p_path->0 ? 'expected_cost' AND (p_path->0->>'expected_cost')::numeric IS DISTINCT FROM v_spent THEN
  RAISE EXCEPTION 'Kostnaden ändrades. Planera om förflyttningen.';
 END IF;
 RETURN jsonb_build_object('id',p_combatant_id,'q',v_q_before,'r',v_r_before,
  'movement_remaining',v_remaining,'spent',v_spent,'status',v_status,
  'current_kp',v_current_kp,'interrupted',v_index<v_step_count);
END $_$;


create or replace function private.follow_adventure_combatant() returns trigger
language plpgsql security definer set search_path='' as $$
declare instance public.combat_instances; f public.adventure_map_figures; m public.campaign_maps;
begin
  if current_setting('alea.icarus_transit',true)=new.id::text then return new; end if;
  select * into instance from public.combat_instances where id=new.combat_id and settings->>'origin'='adventure';
  if not found or new.q is null or new.r is null then return new; end if;
  if instance.settings->>'position_scope'='battle' then
    if current_setting('alea.adventure_path_actor',true) is distinct from new.id::text then
      select * into strict m from public.campaign_maps where id=instance.map_id and campaign_id=instance.campaign_id;
      f.q=old.q;f.r=old.r;
      perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(new.q,new.r)));
    end if;
    return new;
  end if;
  if new.source_instance_key is null or new.source_instance_key !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return new; end if;
  select * into strict f from public.adventure_map_figures where id=new.source_instance_key::uuid
    and map_id=instance.map_id and session_id=instance.session_id for update;
  select * into strict m from public.campaign_maps where id=instance.map_id;
  if current_setting('alea.adventure_path_actor',true) is distinct from new.id::text then
    perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(new.q,new.r)));
  end if;
  perform set_config('alea.hex_move_object',f.id::text,true);
  update public.adventure_map_figures set q=new.q,r=new.r where id=f.id;
  perform set_config('alea.hex_move_object','',true);
  return new;
end $$;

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
  perform private.icarus_path(m,f,c,route);
  perform set_config('alea.adventure_path_actor',c.id::text,true);
  result=public.alea_move_multhex(c.id,p_from_q,p_from_r,p_expected_remaining,p_path);
  perform set_config('alea.adventure_path_actor','',true);
  if f.id is not null and (result->>'interrupted')::boolean then
    perform set_config('alea.hex_move_object',f.id::text,true);
    update public.adventure_map_figures set q=(result->>'q')::int,r=(result->>'r')::int where id=f.id;
    perform set_config('alea.hex_move_object','',true);
  end if;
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

-- Both existing RPC entry points now share the same locked validation.
create or replace function public.alea_move_multhex(p_combatant_id uuid,p_from_q integer,p_from_r integer,
 p_expected_remaining numeric,p_path jsonb) returns jsonb language sql security definer set search_path='' as $$
 select public.haj_move_combatant(p_combatant_id,p_from_q,p_from_r,p_expected_remaining,p_path)
$$;

-- Dispelling can be the only write. Wake both the normal board stream and
-- the turn-version fallback without publishing any actor or effect details.
create function private.icarus_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare e public.combatant_effects;
begin
 if tg_op='DELETE' then e=old;else e=new;end if;
 if exists(select from public.rule_effects d where d.id=e.effect_id and d.modifiers->>'type' in ('flight','air_passage'))
    and private.adventure_motion_visible(e.combat_id,e.combatant_id,'[]'::jsonb) then
  update public.combat_instances set updated_at=clock_timestamp() where id=e.combat_id and status='active';
  if found then perform private.adventure_notify(e.combat_id,true);end if;
 end if;
 return null;
end $$;
revoke all on function private.icarus_changed() from public,anon,authenticated;
create trigger icarus_changed after insert or update or delete on public.combatant_effects
 for each row execute function private.icarus_changed();
