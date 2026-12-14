-- LIVE section: guard
-- Apply between encounters. All edits, functions and grants are transactional.
set local lock_timeout='3s';
set local statement_timeout='20s';
do $guard$
begin
 lock table public.combat_instances in share row exclusive mode;
 if exists(select from public.combat_instances where status in ('active','paused')) then
  raise exception 'Install between encounters only';
 end if;
 if exists(select from (values
   ('private.follow_adventure_combatant','1a1d3044cf98a1278cbcd25013e69f00'),
   ('private.salamander_ground','5c28e69c5a851a07fece3f61c329c823'),
   ('private.validate_adventure_figure','28b5697094f62ebcbe20aa949269f890'),
   ('public.alea_move_multhex','2ed8e5cfbce50346b984c484e2dda76a'),
   ('public.edit_living_map_object','61928b162d03fd210f37e0c661f3387f'),
   ('public.haj_move_combatant','5527d46853cea6982846f661d51a8751'),
   ('public.move_adventure_combatant','37f08dac28b76e45e6a3939f34da021a'),
   ('public.read_adventure_player_objects','60f73a8db8744302e86fc014b1d58441'),
   ('public.read_campaign_map_academy_player','e39b06715300fb076e7be2cfad25913b')
 ) expected(fn,digest) where
   (select md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname||'.'||p.proname=fn) is distinct from digest) then
  raise exception 'Unexpected LIVE routine, review before installing';
 end if;
end $guard$;

-- LIVE section: icarus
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
   select c.pixels into free_pixels from private.movement_mask c
    where c.map_id=m.id and c.runs=mask->'runs';
   if not found then
    select range_agg(int4range((r->>0)::int,(r->>0)::int+(r->>1)::int,'[)')) into free_pixels from jsonb_array_elements(mask->'runs') r;
   end if;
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
language sql stable set search_path='' set plan_cache_mode='force_generic_plan' as $$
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
-- LIVE has one combat terrain snapshot and no separate place editor.
create function private.icarus_path(m public.campaign_maps,f public.adventure_map_figures,c public.combatants,route jsonb)
returns void language plpgsql set search_path='' as $$
declare g private.air_ground; d record; h jsonb; x int; y int; nx int; ny int; n int;
begin
 if jsonb_array_length(route) not between 1 and 160 then raise exception 'Ogiltig väg.';end if;
 if c.state#>>'{footprint,shape}' in ('diamond4','triangle3') then
   f.q=c.q; f.r=c.r;
   perform private.salamander_clearance(m,f,route,c.state->'footprint');
   return;
 end if;
 g=private.air_ground_for(m);
 for d in select * from public.alea_footprint_cells(0,0,public.alea_footprint_shape(c.state,c.name_snapshot),
    coalesce((c.state->'footprint'->>'facing')::int,0)) loop
  x=c.q+d.q;y=c.r+d.r;n=0;
  for h in select value from jsonb_array_elements(route) loop
   nx=(h->>0)::int+d.q;ny=(h->>1)::int+d.r;n=n+1;
   if not private.air_edge(g,x,y,nx,ny)
    or (f.id is not null and exists(select from public.adventure_map_figures a
        left join private.adventure_summons bond on bond.id=a.id and bond.campaign=m.campaign_id
        left join public.combatants actor on actor.id=bond.last_actor and actor.campaign_id=bond.campaign
        cross join lateral public.alea_footprint_cells(a.q,a.r,coalesce(actor.state#>>'{footprint,shape}','single'),
          coalesce((actor.state#>>'{footprint,facing}')::int,0)) b
        where a.map_id=m.id and a.session_id=f.session_id and a.id<>f.id and (b.q,b.r)=(nx,ny)))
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
 IF v_actor.source_type='character' AND NOT v_flight THEN
  PERFORM private.chronicle_walk(i.campaign_id,i.session_id,i.id,i.map_id,v_actor.current_round,
    p_combatant_id,v_actor.source_id,v_index)
    FROM public.combat_instances i WHERE i.id=v_actor.combat_id;
 END IF;
 RETURN jsonb_build_object('id',p_combatant_id,'q',v_q_before,'r',v_r_before,
  'movement_remaining',v_remaining,'spent',v_spent,'status',v_status,
  'current_kp',v_current_kp,'interrupted',v_index<v_step_count);
END $_$;


create or replace function private.follow_adventure_combatant() returns trigger
language plpgsql security definer set search_path='' as $$
declare instance public.combat_instances; f public.adventure_map_figures; m public.campaign_maps;
begin
  -- A direct player move cannot leave solid matter after expiry.
  -- Require validated earth travel or the GM resolution (inside=false).
  if old.state#>>'{jordvag,inside}'='true' and new.state#>>'{jordvag,inside}'='true'
     and current_setting('alea.jord_actor',true) is distinct from new.id::text then
    raise exception 'Figuren är i väggen. SL avgör efter avslutad Jordväg.';
  end if;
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

-- LIVE section: jordvag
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
declare g private.jord_grid; d record; h jsonb; x int; y int; nx int; ny int; n int;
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
 end if;
 g=private.jord_grid_for(m,c);
 flags=array_fill(0,array[jsonb_array_length(route)]);
 for d in select * from public.alea_footprint_cells(0,0,public.alea_footprint_shape(c.state,c.name_snapshot),
   coalesce((c.state->'footprint'->>'facing')::int,0))
   loop
  x=c.q+d.q;y=c.r+d.r;n=0;
  for h in select value from jsonb_array_elements(route) loop
   nx=(h->>0)::int+d.q;ny=(h->>1)::int+d.r;n=n+1;
   if abs(nx-x)+abs(ny-y)+abs(nx-x+ny-y)<>2 then raise exception 'Ogiltigt steg.';end if;
   bits=private.jord_edge(g,x,y,nx,ny);
   if bits is null or (f.id is not null and exists(select from public.adventure_map_figures a
        left join private.adventure_summons bond on bond.id=a.id and bond.campaign=m.campaign_id
        left join public.combatants actor on actor.id=bond.last_actor and actor.campaign_id=bond.campaign
        cross join lateral public.alea_footprint_cells(a.q,a.r,coalesce(actor.state#>>'{footprint,shape}','single'),
          coalesce((actor.state#>>'{footprint,facing}')::int,0)) b
        where a.map_id=m.id and a.session_id=f.session_id and a.id<>f.id and (b.q,b.r)=(nx,ny)))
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

-- LIVE section: stenvagg
-- A single bulk insert creates one radius-zero area per section. The existing
-- combat path validators (including Icarus and Jordväg) read area_terrain.
insert into public.rule_effects
 (code,name,description,polarity,category,target_type,duration_unit,expiration_condition,stacking,modifiers,active)
values ('area_stenvagg','STENVÄGG','Mitthex och en hex åt vardera hållet per EG. 45 KP per sektion. S/2 rutor, S/4 minuter.',
 'neutral','magic','hex','minute','manual','refresh',
 '{"type":"area_terrain","movement_mode":"blocked","sight_mode":"blocked"}',true);

-- LIVE section: oppna
-- ÖPPNA, Grundregler s.47 and Expert s.16. Position locking is unrelated.
-- Opt-in. Remember the original flags so removing a lock restores the template.
alter table public.campaign_map_objects add column opening jsonb
 check(opening is null or (opening->>'kind' in ('door','chest')
 and (opening->>'grade')::integer between -1 and 99));

create function private.open_lock(o public.campaign_map_objects,grade int)
returns public.campaign_map_objects language plpgsql set search_path='' as $$
declare kind text; prior jsonb;
begin
 select case when object_type='door' or lower(name) ~ '(dörr|port|lucka)(,| |$)' then 'door'
             when object_type in ('chest','box') or lower(name) ~ '(kista|låda|skrin)(,| |$)' then 'chest' end
 into kind from public.arcane_object_definitions where id=o.object_definition_id;
 kind=coalesce(o.opening->>'kind',kind);
 if kind is null or grade not between -1 and 99 then raise exception 'Ogiltigt lås eller effektgrad.';end if;
 prior=coalesce(o.opening->'prior',jsonb_build_object('move',o.movement_blocking,'light',o.light_blocking,'earth',o.earth_blocked));
 o.opening=case when grade is not null then jsonb_build_object('kind',kind,'grade',grade,'prior',prior) end;
 if kind='door' then
   o.movement_blocking=coalesce(grade>=0,(prior->>'move')::boolean);
   o.light_blocking=coalesce(grade>=0,(prior->>'light')::boolean);
   o.earth_blocked=coalesce(grade>0,false) or (prior->>'earth')::boolean;
 end if;
 return o;
end $$;
revoke all on function private.open_lock(public.campaign_map_objects,int) from public,anon,authenticated;

-- Use the existing GM-only editor, including its initial live copy, map lock
-- and per-campaign authorisation. Refuse an incompatible editor definition.
do $patch$
declare src text=pg_get_functiondef('public.edit_living_map_object(uuid,boolean,text,uuid,jsonb)'::regprocedure);
begin
 if array_length(string_to_array(src,'shadow_casting,earth_blocked,created_at'),1)<>3
    or strpos(src,'current_bep,movement_blocking,light_blocking,shadow_casting,earth_blocked)')=0
    or strpos(src,'obj.shadow_casting,obj.earth_blocked)')=0
    or strpos(src,'if obj.locked and p_values')=0 then raise exception 'Unexpected living object editor';end if;
 src=replace(src,'shadow_casting,earth_blocked,created_at','shadow_casting,earth_blocked,opening,created_at');
 src=replace(src,'current_bep,movement_blocking,light_blocking,shadow_casting,earth_blocked)',
                 'current_bep,movement_blocking,light_blocking,shadow_casting,earth_blocked,opening)');
 src=replace(src,'obj.shadow_casting,obj.earth_blocked)','obj.shadow_casting,obj.earth_blocked,obj.opening)');
 execute replace(src,'if obj.locked and p_values',$edit$
   if p_values?'opening_grade' then
     obj=private.open_lock(obj,(p_values->>'opening_grade')::integer);
     update public.campaign_map_objects set opening=obj.opening,movement_blocking=obj.movement_blocking,
       earth_blocked=obj.earth_blocked,light_blocking=obj.light_blocking where id=obj.id;
     return obj.id;
   end if;
   if obj.opening->>'kind'='door' and p_values ?| array['movement_blocking','earth_blocked','light_blocking']
     then raise exception 'Dörrens lås styr passage och sikt.';end if;
   if obj.locked and p_values$edit$);
 -- Only the visible state, never the grade or saved GM flags, leaves the editor.
 src=pg_get_functiondef('public.read_adventure_player_objects(uuid)'::regprocedure);
 if strpos(src,'''scale_factor'',o.scale_factor,')=0 then raise exception 'Unexpected player object projection';end if;
 execute replace(src,'''scale_factor'',o.scale_factor,',$projection$'scale_factor',o.scale_factor,
   'opened',o.opening->>'grade'='-1','opening_kind',o.opening->>'kind',$projection$);
end $patch$;

-- Same axial grid as nearestHex. All clients use the same projected cell,
-- including on a rotated, thin door snapped between two hexes.
create function public.read_open_spell_objects(p_fight uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',coalesce(o.prepared_id,o.id),'name',d.name,'kind',o.opening->>'kind',
   'opened',o.opening->>'grade'='-1','sealed',(o.opening->>'grade')::int>0,
   'x',o.x,'y',o.y,'rotation',o.rotation,'version',o.updated_at,
   'width',d.width_m*o.scale_factor*ppm,'depth',d.depth_m*o.scale_factor*ppm,
   'q',case when dq>dr and dq>ds then -rr-ss else qq end,
   'r',case when not(dq>dr and dq>ds) and dr>ds then -qq-ss else rr end)
   order by o.layer_order,o.id),'[]'::jsonb)
 from public.combat_instances i join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
 join public.campaign_map_objects o on o.map_id=m.id and o.campaign_id=i.campaign_id
   and o.live=(m.objects_initialized_at is not null) and o.player_visible and o.opening is not null
 join public.arcane_object_definitions d on d.id=o.object_definition_id
 left join public.campaign_map_academy a on a.map_id=m.id
 cross join lateral (select coalesce((a.configuration->>'pixelsPerMeter')::float8,m.pixels_per_meter,m.height/45.0) ppm) s
 cross join lateral (select o.y/(1.5*ppm) r0) b
 cross join lateral (select o.x/(sqrt(3)*ppm)-r0/2 q0) c
 cross join lateral (select floor(q0+.5) qq,floor(r0+.5) rr,floor(.5-q0-r0) ss) rounded
 cross join lateral (select abs(qq-q0) dq,abs(rr-r0) dr,abs(ss+q0+r0) ds) delta
 where i.id=p_fight and private.adventure_live_access(i.id)
   and (m.fully_revealed or private.is_campaign_map_object_discovered(m.id,m.campaign_id,point(o.x,o.y)))
$$;

-- The GM rolls through the existing dice engine. Commit the object, receipt
-- and log together. A lost response can be retried without another roll.
create function public.resolve_open_spell(p_action uuid,p_object uuid,p_version timestamptz,p_result jsonb,p_die int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.combat_actions; f public.combat_instances; actor public.combatants;
 m public.campaign_maps; obj public.campaign_map_objects; target jsonb;
 eg integer; grade integer; outcome text; receipt jsonb; msg text; live_id uuid;
begin
 select * into strict a from public.combat_actions where id=p_action
   and (private.is_campaign_gm(campaign_id) or private.is_admin()) and action_type='spell'
   and source_data#>>'{magic_binding,code}'='spell_oppna' for update;
 if a.status='resolved' and a.result#>>'{opening,id}'=p_object::text then return a.result;end if;
 select * into strict f from public.combat_instances where id=a.combat_id and campaign_id=a.campaign_id
   and status='active' and active_actor_id=a.combatant_id and private.adventure_live_access(id);
 select * into strict actor from public.combatants where id=a.combatant_id and combat_id=f.id;
 eg=(a.source_data->>'effect_grade')::int;
 if (a.status='resolving' and a.source_data->>'casting_spell'='true' and eg between 1 and 99
     and (a.source_data->>'ready_round')::int<=f.round_number and jsonb_typeof(p_result->'success')='boolean'
     and (p_result->>'roll')::int between 1 and 20) is not true then raise exception 'Kastet är inte giltigt.';end if;
 select * into strict m from public.campaign_maps where id=f.map_id and campaign_id=f.campaign_id for update;
 select t into target from jsonb_array_elements(public.read_open_spell_objects(f.id)) t
   where t->>'id'=p_object::text and t->>'opened'='false' and (t->>'version')::timestamptz=p_version;
 select * into obj from public.campaign_map_objects o where o.map_id=m.id and o.campaign_id=m.campaign_id
   and o.live=(m.objects_initialized_at is not null) and coalesce(o.prepared_id,o.id)=p_object for update;
 grade=(obj.opening->>'grade')::int;
 if target is null or grade is null or grade<0 or obj.updated_at is distinct from p_version
    or actor.state#>>'{jordvag,inside}'='true' or not exists(
      select from public.alea_footprint_cells(actor.q,actor.r,public.alea_footprint_shape(actor.state,actor.name_snapshot),
       coalesce((actor.state#>>'{footprint,facing}')::int,0)) h
      where greatest(abs(h.q-(target->>'q')::int),abs(h.r-(target->>'r')::int),
       abs(h.q+h.r-(target->>'q')::int-(target->>'r')::int))<=1)
 then outcome='stale';msg='Målet är inte längre tillgängligt.';
 elsif p_result->>'success'='false' then outcome='miss';msg='Kastet misslyckas.';
 elsif p_result->>'blocked_by_beskyddare'='true' then outcome='blocked';msg='Beskyddare stoppar magin.';
 elsif grade>0 and (p_die is null or p_die not between 1 and 20) then raise exception 'Motståndsslag saknas.';
 elsif grade>0 and p_die>greatest(1,least(19,10+eg-grade)) then outcome='hold';msg='Förseglingen håller.';
 else
   live_id=public.edit_living_map_object(m.id,true,'edit',obj.id,'{"opening_grade":-1}'::jsonb);
   outcome=case when grade>0 then 'break' else 'plain' end;
   msg=case when grade>0 then 'Förseglingen brister. ' else '' end||
     case when obj.opening->>'kind'='door' then 'Dörren öppnas.' else 'Locket öppnas.' end;
 end if;
 receipt=p_result||jsonb_build_object('cast_round',f.round_number,'effect_grade',eg,
   'effect_applied',outcome in ('break','plain'),'resisted',outcome='hold',
   'opening',jsonb_build_object('id',p_object,'outcome',outcome,'message',msg,
     'die',case when outcome in ('hold','break') then p_die end));
 update public.combat_actions set status='resolved',result=receipt,target_combatant_id=null,updated_at=now() where id=a.id;
 insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
 values(f.id,f.campaign_id,f.round_number,'magic',actor.id,'spell_manual',actor.name_snapshot||' · Öppna · '||msg,receipt,a.player_visible);
 return receipt;
end $$;
revoke all on function public.read_open_spell_objects(uuid),public.resolve_open_spell(uuid,uuid,timestamptz,jsonb,int) from public,anon;
grant execute on function public.read_open_spell_objects(uuid),public.resolve_open_spell(uuid,uuid,timestamptz,jsonb,int) to authenticated;

-- LIVE section: map_door_placement
-- A door is a normal map object. Its first jamb is at local -width/2.
-- The sign picks the opening side. The magnitude is used only while open.
-- NULL keeps unconfigured legacy objects and their original flags intact.
alter table public.campaign_map_objects add column door_swing smallint
  check (door_swing between -90 and 90 and door_swing<>0);

-- Extend the current manager command in place. Keep its map lock, authorisation,
-- one-time snapshot, retry IDs and campaign-scoped template lookup.
do $doors$
declare
 src text=pg_get_functiondef('public.edit_living_map_object(uuid,boolean,text,uuid,jsonb)'::regprocedure);
begin
 if array_length(string_to_array(src,'shadow_casting,earth_blocked,opening,created_at'),1)<>3
    or strpos(src,'obj.shadow_casting,obj.earth_blocked,obj.opening)')=0
    or strpos(src,'def.default_rotation,')=0
    or strpos(src,'scale_factor=coalesce((p_values->>''scale_factor'')::numeric,scale_factor),')=0
    or strpos(src,'if obj.opening->>''kind''=''door'' and p_values')=0
    or strpos(src,'if p_values?''opening_grade'' then')=0
    or strpos(src,'if obj.locked and p_values')=0
    or strpos(src,'if p_action=''place'' then')=0
    or strpos(src,'def.movement_blocking,def.light_blocking,def.shadow_casting)')=0
    then raise exception 'Unexpected map editor version for two-point doors';end if;
 src=replace(src,'shadow_casting,earth_blocked,opening,created_at','shadow_casting,earth_blocked,opening,door_swing,created_at');
 src=replace(src,'shadow_casting,earth_blocked,opening)','shadow_casting,earth_blocked,opening,door_swing)');
 src=replace(src,'obj.shadow_casting,obj.earth_blocked,obj.opening)','obj.shadow_casting,obj.earth_blocked,obj.opening,obj.door_swing)');
 src=replace(src,'if p_action=''place'' then','if p_action in (''place'',''place_door'') then');
 src=replace(src,'object_definition_id,x,y,rotation,layer_order,',
 $insert$object_definition_id,x,y,rotation,scale_factor,door_swing,layer_order,$insert$);
 src=replace(src,'def.default_rotation,',$values$
    case when p_action='place_door' then mod(mod((p_values->>'rotation')::numeric,360)+360,360) else def.default_rotation end,
    case when p_action='place_door' then (p_values->>'scale_factor')::numeric else 1 end,
    case when p_action='place_door' then 90 end,$values$);
 src=replace(src,'def.movement_blocking,def.light_blocking,def.shadow_casting)',
    '(p_action=''place_door'' or def.movement_blocking),(p_action=''place_door'' or def.light_blocking),def.shadow_casting)');
 src=replace(src,'if def.width_m is null',$verify$
   if p_action='place_door' and (
      (def.object_type='door' or lower(def.name) ~ '(dörr|port|lucka)(,| |$)') is not true
      or (abs((p_values->>'rotation')::numeric)<'Infinity'::numeric) is not true
      or ((p_values->>'scale_factor')::numeric>0 and (p_values->>'scale_factor')::numeric<'Infinity'::numeric) is not true
   ) then raise exception 'Välj en dörr och två olika fästpunkter.';end if;
   if def.width_m is null$verify$);

 -- Use the same lock implementation for both campaign preparation and play.
 -- A configured, closed, unlocked door has no spell target. Its sill still
 -- blocks light and movement. A successful ÖPPNA always swings fully open.
 src=replace(src,'if p_values?''opening_grade'' then',$update$
   if p_values?'door_swing' then
     select * into strict def from public.arcane_object_definitions where id=obj.object_definition_id;
     if (def.object_type='door' or lower(def.name) ~ '(dörr|port|lucka)(,| |$)') is not true
       or (abs((p_values->>'door_swing')::integer) between 1 and 90) is not true
       or (not p_values?'opening_grade' and abs((p_values->>'door_swing')::integer)<>abs(coalesce(obj.door_swing,90)))
       then raise exception 'Ogiltig dörr.'; end if;
     if obj.locked and sign((p_values->>'door_swing')::smallint)<>sign(coalesce(obj.door_swing,90))
       then raise exception 'Objektets position är låst.'; end if;
     obj.door_swing=(p_values->>'door_swing')::smallint;
   end if;
   if p_values?'opening_grade' and obj.door_swing is not null then
     obj=private.open_lock(obj,(p_values->>'opening_grade')::integer);
     if not p_values?'door_swing' or (obj.opening->>'grade')::integer is distinct from -1 then
       obj.door_swing=sign(obj.door_swing)*90;
     end if;
     obj.movement_blocking=true;
     obj.light_blocking=true;
     if obj.opening->>'grade'='-1' then
       -- Clearance for a token of diameter 30% of the span, measured on the
       -- perpendicular centre line. The scale cancels from both ratios.
       select * into strict def from public.arcane_object_definitions where id=obj.object_definition_id;
       obj.movement_blocking=1.15*cosd(abs(obj.door_swing))+
        (.15+.5*def.depth_m/def.width_m)*sind(abs(obj.door_swing))>=.5;
       obj.light_blocking=cosd(abs(obj.door_swing))+
        (.5*def.depth_m/def.width_m)*sind(abs(obj.door_swing))>=.5;
     end if;
     update public.campaign_map_objects set opening=obj.opening,door_swing=obj.door_swing,
       movement_blocking=obj.movement_blocking,earth_blocked=obj.earth_blocked,light_blocking=obj.light_blocking
       where id=obj.id;
     return obj.id;
   end if;
   if p_values?'opening_grade' then$update$);
 src=replace(src,'if obj.opening->>''kind''=''door'' and p_values',
    'if (obj.opening->>''kind''=''door'' or (obj.door_swing is not null and obj.movement_blocking and obj.light_blocking)) and p_values');
 src=replace(src,'scale_factor=coalesce((p_values->>''scale_factor'')::numeric,scale_factor),',
    'scale_factor=coalesce((p_values->>''scale_factor'')::numeric,scale_factor),door_swing=obj.door_swing,');
 if strpos(src,'rotation,scale_factor,door_swing,layer_order,')=0
   or strpos(src,'door_swing=obj.door_swing,')=0 or strpos(src,'Välj en dörr')=0
   then raise exception 'Unexpected object geometry definition';end if;
 execute src;

 -- Keep grades and all private lock metadata out of the player projection.
 src=pg_get_functiondef('public.read_adventure_player_objects(uuid)'::regprocedure);
 if strpos(src,'''opening_kind'',o.opening->>''kind''')=0 then raise exception 'Unexpected map projection';end if;
 src=replace(src,'''opened'',o.opening->>''grade''=''-1''',
   $view$'opened',coalesce(o.opening->>'grade'='-1',false)$view$);
 execute replace(src,'''opening_kind'',o.opening->>''kind''',
  $view$'opening_kind',case when o.door_swing is not null then 'door' else o.opening->>'kind' end,
   'door_swing',o.door_swing$view$);
 src=pg_get_functiondef('public.read_open_spell_objects(uuid)'::regprocedure);
 if strpos(src,'''kind'',o.opening->>''kind''')=0 or strpos(src,'and o.player_visible and o.opening is not null')=0
   then raise exception 'Unexpected combat projection';end if;
 src=replace(src,'''opened'',o.opening->>''grade''=''-1''',
   $view$'opened',coalesce(o.opening->>'grade'='-1',false)$view$);
 src=replace(src,'''kind'',o.opening->>''kind''',
  $view$'kind',coalesce(o.opening->>'kind','door'),'door_swing',o.door_swing,'unlocked',o.opening is null$view$);
 -- Show existing manually solid doors in combat without turning them into spell targets.
 src=replace(src,'and o.player_visible and o.opening is not null','and o.player_visible');
 if strpos(src,'where i.id=p_fight')=0 then raise exception 'Unexpected combat filter';end if;
 execute replace(src,'where i.id=p_fight',$view$where (o.opening is not null
     or (o.movement_blocking and o.light_blocking
       and (o.door_swing is not null or d.object_type='door' or lower(d.name) ~ '(dörr|port|lucka)(,| |$)')))
   and i.id=p_fight$view$);
end $doors$;

-- LIVE section: door_library_and_secrets
-- A library style belongs to a template. A secret belongs to one placement.
-- Existing custom artwork, sizes, BEP and all placed objects remain untouched.
insert into public.arcane_object_definitions
 (object_key,name,object_type,library_category,image_asset_key,width_m,depth_m,height_m,
  movement_blocking,light_blocking,footprint)
select 'map-door-'||style,label,'door','Byggnadsdelar','',w,d,h,true,true,
 jsonb_build_object('shape','rectangle','door_style',style)
from (values
 ('wood',        'Enkel trädörr', 1.00,0.08,2.05),
 ('wood-double', 'Dubbel trädörr',2.00,0.08,2.05),
 ('stone',       'Enkel stendörr',1.20,0.22,2.20),
 ('stone-double','Dubbel stendörr',2.40,0.22,2.20),
 ('iron',        'Enkel järndörr',1.10,0.12,2.10),
 ('iron-double', 'Dubbel järndörr',2.20,0.12,2.10)
) as styles(style,label,w,d,h)
-- The existing CORE oak door already uses the same procedural leaf.
where style<>'wood' or not exists(
 select from public.arcane_object_definitions where campaign_id is null and active
 and lower(name)='enkel trädörr' and width_m>0 and depth_m>0 and height_m>0)
on conflict (object_key) do nothing;

alter table public.campaign_map_objects add column secret_door boolean not null default false;

-- Extend the authorised editor, keeping its map lock, snapshot and retry semantics.
-- A secret starts hidden in the very same INSERT, even when placed during play.
-- Revealing it changes only player_visible. Both player projections already
-- require that flag and discovery. Never include secret_door in either response.
do $doors$
declare
 src text=pg_get_functiondef('public.edit_living_map_object(uuid,boolean,text,uuid,jsonb)'::regprocedure);
begin
 if array_length(string_to_array(src,'opening,door_swing,created_at'),1)<>3
    or strpos(src,'obj.opening,obj.door_swing)')=0
    or strpos(src,'top_layer,coalesce((p_values->>''player_visible'')::boolean,true)')=0
    or strpos(src,'if p_values?''door_swing'' then')=0
    or strpos(src,'obj.movement_blocking=1.15*cosd')=0
    or strpos(src,'if obj.id is not null then return obj.id; end if;')=0
    then raise exception 'Unexpected door placement editor';end if;
 src=replace(src,'opening,door_swing,created_at','opening,door_swing,secret_door,created_at');
 src=replace(src,'earth_blocked,opening,door_swing)','earth_blocked,opening,door_swing,secret_door)');
 src=replace(src,'obj.opening,obj.door_swing)','obj.opening,obj.door_swing,obj.secret_door)');
 src=replace(src,'if obj.id is not null then return obj.id; end if;',$place$
   if obj.id is not null then return obj.id; end if;
   if p_action<>'place_door' and (p_values->>'secret_door')::boolean then
     raise exception 'Välj en dörr för att skapa en lönndörr.';
   end if;$place$);
 src=replace(src,'scale_factor,door_swing,layer_order,','scale_factor,door_swing,earth_blocked,secret_door,layer_order,');
 src=replace(src,'top_layer,coalesce((p_values->>''player_visible'')::boolean,true)',$place$
    coalesce(def.footprint->>'door_style' in ('iron','iron-double'),false),
    coalesce((p_values->>'secret_door')::boolean,false),top_layer,
    not coalesce((p_values->>'secret_door')::boolean,false) and coalesce((p_values->>'player_visible')::boolean,true)$place$);
 src=replace(src,'if p_values?''door_swing'' then',$edit$
   if p_values?'secret_door' then
     if p_values-'secret_door'<>'{}'::jsonb or jsonb_typeof(p_values->'secret_door')<>'boolean'
       or not exists(select from public.arcane_object_definitions d where d.id=obj.object_definition_id
         and (obj.door_swing is not null or obj.opening->>'kind'='door'
              or d.object_type='door' or lower(d.name) ~ '(dörr|port|lucka)(,| |$)'))
     then raise exception 'Ogiltig lönndörr.';end if;
     update public.campaign_map_objects set secret_door=(p_values->>'secret_door')::boolean,
       player_visible=case when not secret_door and (p_values->>'secret_door')::boolean
          then false else player_visible end
       where id=obj.id;
     return obj.id;
   end if;
   if p_values?'door_swing' then$edit$);
 -- Double leaves swing symmetrically. The centre gap must fit the same
 -- 30%-of-span token as the single-door model. A ray needs only a positive gap.
 src=replace(src,'obj.movement_blocking=1.15*cosd',$gap$
       if def.footprint->>'door_style' in ('wood-double','stone-double','iron-double') then
         obj.light_blocking=cosd(abs(obj.door_swing))+def.depth_m/def.width_m*sind(abs(obj.door_swing))>=1;
         obj.movement_blocking=cosd(abs(obj.door_swing))+def.depth_m/def.width_m*sind(abs(obj.door_swing))>=.7;
       else
         obj.movement_blocking=1.15*cosd$gap$);
 src=replace(src,'(.5*def.depth_m/def.width_m)*sind(abs(obj.door_swing))>=.5;',
                 '(.5*def.depth_m/def.width_m)*sind(abs(obj.door_swing))>=.5; end if;');
 if strpos(src,'door_swing,earth_blocked,secret_door,layer_order,')=0
   or strpos(src,'earth_blocked,opening,door_swing,secret_door)')=0
   then raise exception 'Missing door placement columns';end if;
 execute src;

 src=pg_get_functiondef('public.read_adventure_player_objects(uuid)'::regprocedure);
 if strpos(src,'''image_crop'',d.image_crop')=0 or strpos(src,'and o.player_visible')=0
   then raise exception 'Unexpected player object projection';end if;
 execute replace(src,'''image_crop'',d.image_crop',
   $view$'image_crop',d.image_crop,'door_style',d.footprint->>'door_style'$view$);
 src=pg_get_functiondef('public.read_open_spell_objects(uuid)'::regprocedure);
 if strpos(src,'''door_swing'',o.door_swing')=0 or strpos(src,'and o.player_visible')=0
   then raise exception 'Unexpected spell object projection';end if;
 execute replace(src,'''door_swing'',o.door_swing',
   $view$'door_swing',o.door_swing,'door_style',d.footprint->>'door_style'$view$);
end $doors$;

-- LIVE section: hidden_wall_passages
-- A wicket and a wall hatch default to concealed. The standard secret_door
-- switch also lets an existing door span an authored wall.
insert into public.arcane_object_definitions
 (object_key,name,object_type,library_category,image_asset_key,width_m,depth_m,height_m,
  movement_blocking,light_blocking,footprint)
values
 ('map-door-wicket','Liten lönndörr i sten','door','Byggnadsdelar','',.85,.14,1.55,
  true,true,'{"shape":"rectangle","door_style":"wicket"}'),
 ('map-door-hatch','Dold vägglucka i trä','door','Byggnadsdelar','',.75,.09,.85,
  true,true,'{"shape":"rectangle","door_style":"hatch"}')
on conflict (object_key) do nothing;

alter table public.campaign_map_objects add column passage_depth_m numeric
  check(passage_depth_m>0 and passage_depth_m<'Infinity'::numeric);

-- Keep template selection, campaign checks, prepared copies and locks in the
-- existing editor. The eye controls visibility and never unlocks the door.
do $editor$
declare src text=pg_get_functiondef('public.edit_living_map_object(uuid,boolean,text,uuid,jsonb)'::regprocedure);
begin
 if array_length(string_to_array(src,'door_swing,secret_door,created_at'),1)<>3
    or strpos(src,'door_swing,secret_door)')=0 or strpos(src,'obj.door_swing,obj.secret_door)')=0
    or strpos(src,'if def.width_m is null')=0 or strpos(src,'if p_values?''secret_door'' then')=0
    then raise exception 'Unexpected secret door editor';end if;
 src=replace(src,'door_swing,secret_door,created_at','door_swing,secret_door,passage_depth_m,created_at');
 src=replace(src,'door_swing,secret_door)','door_swing,secret_door,passage_depth_m)');
 src=replace(src,'obj.door_swing,obj.secret_door)','obj.door_swing,obj.secret_door,obj.passage_depth_m)');
 src=replace(src,'if def.width_m is null',$place$
   if def.footprint->>'door_style' in ('wicket','hatch') then
     if p_action='place' then
       p_action='place_door';
       p_values=p_values||jsonb_build_object('scale_factor',1,'rotation',def.default_rotation);
     end if;
     p_values=p_values||'{"secret_door":true,"player_visible":false}'::jsonb;
   end if;
   if def.width_m is null$place$);
 execute replace(src,'if p_values?''secret_door'' then',$depth$
   if p_values?'passage_depth_m' then
     if not obj.secret_door or obj.locked or p_values-'passage_depth_m'<>'{}'::jsonb
        or jsonb_typeof(p_values->'passage_depth_m')<>'number' then
       raise exception 'Välj en lönndörr med olåst position.';
     end if;
     update public.campaign_map_objects set passage_depth_m=(p_values->>'passage_depth_m')::numeric where id=obj.id;
     return obj.id;
   end if;
   if p_values?'secret_door' then$depth$);
end $editor$;

-- Work in map pixels. Each plane is an outward unit normal, relative to the
-- fixed sill (never the rotated door leaf). Preserve the two sides of an
-- intersected line, including their painted wall faces.
create function private.cut_wall_shape(shape jsonb,origin point,axes point[],limits float8[])
returns setof jsonb language plpgsql immutable set search_path='' as $$
declare pts point[]; outer_pts point[]; inner_pts point[]; u point; v point; a point; b point; hit point;
 i int; j int; x float8; y float8; lo float8; hi float8; t float8; t0 float8; t1 float8;
 piece jsonb; fragments jsonb[]='{}'; vertices jsonb;
begin
 select array_agg(point((p->>0)::float8,(p->>1)::float8) order by n) into pts
 from jsonb_array_elements(shape->'points') with ordinality t(p,n);
 if coalesce(cardinality(pts),0)<2 then return next shape;return;end if;
 for i in 1..4 loop
   if not exists(select from unnest(pts) p where ((p-origin)/axes[i])[0]<=limits[i]) then
     return next shape;return;
   end if;
 end loop;
 if shape->>'closed'='true' then
   -- Split off the outside of each half-plane. The discarded inside is the
   -- passage. The remaining polygons still block diagonal entry at the jambs.
   for i in 1..4 loop
     outer_pts='{}';inner_pts='{}';
     a=pts[cardinality(pts)];x=((a-origin)/axes[i])[0]-limits[i];
     foreach b in array pts loop
       y=((b-origin)/axes[i])[0]-limits[i];
       if (x>0)<>(y>0) then
         t=x/(x-y);hit=a+(b-a)*point(t,0);
         outer_pts=array_append(outer_pts,hit);inner_pts=array_append(inner_pts,hit);
       end if;
       if y>0 then outer_pts=array_append(outer_pts,b);
       else inner_pts=array_append(inner_pts,b);end if;
       a=b;x=y;
     end loop;
     if cardinality(inner_pts)<3 then return next shape;return;end if;
     if cardinality(outer_pts)>=3 then
       select jsonb_agg(jsonb_build_array(p[0],p[1]) order by n) into vertices
       from unnest(outer_pts) with ordinality t(p,n);
       fragments=array_append(fragments,jsonb_set(shape,'{points}',vertices));
     end if;
     pts=inner_pts;
   end loop;
   return query select unnest(fragments);
   return;
 end if;
 if cardinality(pts)=2 and jsonb_typeof(shape->'face')='array' and jsonb_array_length(shape->'face')=2 then
   u=point((shape#>>'{face,0,0}')::float8,(shape#>>'{face,0,1}')::float8);
   v=point((shape#>>'{face,1,0}')::float8,(shape#>>'{face,1,1}')::float8);
 end if;
 for j in 2..cardinality(pts) loop
   a=pts[j-1];b=pts[j];lo=0;hi=1;
   for i in 1..4 loop
     x=((a-origin)/axes[i])[0]-limits[i];y=((b-origin)/axes[i])[0]-limits[i];
     if x>0 and y>0 then lo=1;exit;end if;
     if x>0 then lo=greatest(lo,x/(x-y));end if;
     if y>0 then hi=least(hi,x/(x-y));end if;
   end loop;
   if lo>=hi then lo=1;hi=1;end if;
   for t0,t1 in values (0::float8,lo),(hi,1::float8) loop
     if t1-t0<1e-9 then continue;end if;
     select jsonb_agg(jsonb_build_array(p[0],p[1]) order by n) into vertices
       from (values (1,a+(b-a)*point(t0,0)),(2,a+(b-a)*point(t1,0))) z(n,p);
     piece=jsonb_set(shape,'{points}',vertices);
     if u is not null then
       select jsonb_agg(jsonb_build_array(p[0],p[1]) order by n) into vertices
         from (values (1,u+(v-u)*point(t0,0)),(2,u+(v-u)*point(t1,0))) z(n,p);
       piece=jsonb_set(piece,'{face}',vertices);
     end if;
     return next piece;
   end loop;
 end loop;
end $$;

-- Temporary, per-read projection. No changes to the authored map, no bypass
-- for other objects, occupied cells, terrain, or undiscovered rooms.
create function private.passage_config(board uuid,cfg jsonb,mode text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 door record; dir point; side point; geometry jsonb; mask jsonb; extra jsonb;
 w float8; h float8; c float8; s float8; reach float8; dx float8; dy float8; mw int; mh int;
begin
 if cfg is null then return cfg;end if;
 for door in
   select o.x::float8 x,o.y::float8 y,o.rotation::float8 angle,
     (d.width_m*o.scale_factor)::float8 span,coalesce(o.passage_depth_m,1.5)::float8 depth,
     coalesce((cfg->>'pixelsPerMeter')::float8,m.pixels_per_meter,m.height/45.0) ppm,
     m.width,m.height
   from public.campaign_maps m join public.campaign_map_objects o on o.map_id=m.id and o.campaign_id=m.campaign_id
   join public.arcane_object_definitions d on d.id=o.object_definition_id
   where m.id=board and o.live=(m.objects_initialized_at is not null) and o.secret_door
     and o.player_visible and o.opening->>'grade'='-1' and d.width_m>0
     and case when mode='movement' then not o.movement_blocking else not o.light_blocking end
     and (mode<>'player' or private.is_campaign_map_object_discovered(m.id,m.campaign_id,point(o.x,o.y)))
   order by o.id
 loop
   w=door.span*door.ppm/2;h=door.depth*door.ppm/2;
   c=cosd(door.angle);s=sind(door.angle);
   dir=point(c,s);side=point(-s,c);
   select coalesce(jsonb_agg(piece order by k,n),'[]'::jsonb) into geometry
   from jsonb_array_elements(cfg->'geometry') with ordinality g(shape,k)
   cross join lateral private.cut_wall_shape(shape,point(door.x,door.y),
       array[dir,point(-c,-s),side,point(s,-c)],array[w,w,h,h]) with ordinality p(piece,n);
   cfg=jsonb_set(cfg,'{geometry}',geometry);
   mask=cfg->'freeSight';
   if coalesce(jsonb_array_length(mask->'runs'),0)=0 then continue;end if;
   mw=(mask->>'width')::int;mh=(mask->>'height')::int;
   if mw not between 1 and 1536 or mh not between 1 and 1536 then continue;end if;
   dx=door.width::float8/mw;dy=door.height::float8/mh;reach=abs(s)*w+abs(c)*h;
   -- Intersect each horizontal scan line with the two door-local slabs.
   with lines as (
     select row_no,(row_no+.5)*dy-door.y v from generate_series(
       greatest(0,ceil((door.y-reach)/dy-.5))::int,least(mh-1,floor((door.y+reach)/dy-.5))::int) row_no
   ), spans as (
     select row_no,
       greatest(0,ceil((door.x+greatest(
         case when abs(c)>1e-10 then -s*v/c-w/abs(c) end,
         case when abs(s)>1e-10 then c*v/s-h/abs(s) end))/dx-.5-1e-8))::int first_x,
       least(mw-1,floor((door.x+least(
         case when abs(c)>1e-10 then -s*v/c+w/abs(c) end,
         case when abs(s)>1e-10 then c*v/s+h/abs(s) end))/dx-.5+1e-8))::int last_x
     from lines where (abs(c)>1e-10 or abs(s*v)<=w) and (abs(s)>1e-10 or abs(c*v)<=h)
   )
   select jsonb_agg(jsonb_build_array(row_no*mw+first_x,last_x-first_x+1) order by row_no)
   into extra from spans where last_x>=first_x;
   if extra is not null then cfg=jsonb_set(cfg,'{freeSight,runs}',(mask->'runs')||extra);end if;
 end loop;
 return cfg;
end $$;

-- The position trigger runs under the invoking GM's RLS. Neither helper
-- elevates privileges or makes the private schema available through REST.
revoke all on function private.cut_wall_shape(jsonb,point,point[],float8[]),private.passage_config(uuid,jsonb,text) from public,anon;
grant execute on function private.cut_wall_shape(jsonb,point,point[],float8[]),private.passage_config(uuid,jsonb,text) to authenticated;

do $integrate$
declare src text; f text; old text='select configuration into config from public.campaign_map_academy where map_id=m.id;';
begin
 foreach f in array array['private.salamander_ground(public.campaign_maps,public.adventure_map_figures,jsonb)',
    'private.air_ground_for(public.campaign_maps)','private.jord_barriers(public.campaign_maps)'] loop
   src=pg_get_functiondef(f::regprocedure);
   if strpos(src,old)=0 then raise exception 'Unexpected ground reader %',f;end if;
   execute replace(src,old,old||$patch$
   config=private.passage_config(m.id,config,'movement');$patch$);
 end loop;
 src=pg_get_functiondef('private.validate_adventure_figure()'::regprocedure);
 if strpos(src,'a.configuration config,')=0 then raise exception 'Unexpected position guard';end if;
 execute replace(src,'a.configuration config,',$patch$private.passage_config(m.id,a.configuration,'movement') config,$patch$);
 src=pg_get_functiondef('public.read_campaign_map_academy_player(uuid)'::regprocedure);
 if strpos(src,'config := map_row.configuration;')=0 then raise exception 'Unexpected lighting projection';end if;
 execute replace(src,'config := map_row.configuration;',
    $patch$config := private.passage_config(p_map_id,map_row.configuration,'player');$patch$);
end $integrate$;

-- Only revealed, discoverable open passages need a painted threshold. Supply
-- the span in the same units as each existing projection, never the GM flag.
do $threshold$
declare src text; marker text='''door_swing'',o.door_swing';
 depth text=$d$case when o.secret_door and o.opening->>'grade'='-1' and not o.light_blocking
   then coalesce(o.passage_depth_m,1.5) end$d$;
begin
 src=pg_get_functiondef('public.read_adventure_player_objects(uuid)'::regprocedure);
 if strpos(src,marker)=0 or strpos(src,'and o.player_visible')=0 then raise exception 'Unexpected player door';end if;
 execute replace(src,marker,marker||',''passage_depth_m'','||depth);
 src=pg_get_functiondef('public.read_open_spell_objects(uuid)'::regprocedure);
 if strpos(src,marker)=0 or strpos(src,'and o.player_visible')=0 then raise exception 'Unexpected combat door';end if;
 execute replace(src,marker,marker||',''passage_depth'','||depth||'*ppm');
end $threshold$;

-- LIVE section: postcheck
do $check$
begin
 if not exists(select from pg_proc where oid='private.icarus_objects(uuid)'::regprocedure
    and proconfig @> array['plan_cache_mode=force_generic_plan'])
 or exists(select from (values ('private.salamander_ground'),('private.air_ground_for'),('private.jord_barriers')) required(fn)
    where not exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname||'.'||p.proname=fn and p.prosrc like '%private.movement_mask%' and p.prosrc like '%private.passage_config%')) then
   raise exception 'Movement dependencies missing';
 end if;
end $check$;
