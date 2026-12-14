-- Only the static free-floor mask is reusable. The actual outline, dimensions,
-- active object layer, secret passages and combat occupancy stay live.
create table private.movement_mask (
 map_id uuid primary key references public.campaign_map_academy(map_id) on update cascade on delete cascade,
 runs jsonb not null,
 pixels int4multirange not null
);
alter table private.movement_mask enable row level security;
revoke all on private.movement_mask from public, anon, authenticated;

-- Optional derived data must not introduce new validation on map saves.
-- The original path below still checks any data that cannot be compiled.
create function private.compile_movement_mask(runs jsonb) returns int4multirange
language plpgsql immutable strict set search_path='' as $compile$
begin
 if jsonb_typeof(runs)<>'array' then return null;end if;
 return (select range_agg(int4range((r->>0)::int,(r->>0)::int+(r->>1)::int,'[)'))
         from jsonb_array_elements(runs) r);
exception when data_exception then return null;
end
$compile$;
revoke all on function private.compile_movement_mask(jsonb) from public, anon, authenticated;

-- Only the source table's AFTER trigger maintains the private derived row.
-- No RPC or client write permission on the cache.
create function private.refresh_movement_mask() returns trigger
language plpgsql security definer set search_path='' as $refresh$
declare runs_in jsonb; compiled int4multirange;
begin
 if tg_relid<>'public.campaign_map_academy'::regclass or tg_when<>'AFTER' then
   raise exception 'Unexpected mask source';
 end if;
 runs_in=new.configuration#>'{freeSight,runs}';
 if tg_op='UPDATE' and old.map_id=new.map_id and
    (old.configuration#>'{freeSight,runs}') is not distinct from runs_in then return null;end if;
 compiled=private.compile_movement_mask(runs_in);
 if compiled is null then
   delete from private.movement_mask where map_id=new.map_id;
 else
   insert into private.movement_mask(map_id,runs,pixels) values(new.map_id,runs_in,compiled)
   on conflict(map_id) do update set runs=excluded.runs,pixels=excluded.pixels;
 end if;
 return null;
end
$refresh$;
revoke all on function private.refresh_movement_mask() from public, anon, authenticated;
create trigger refresh_movement_mask after insert or update of configuration
 on public.campaign_map_academy for each row execute function private.refresh_movement_mask();

with existing as materialized (
 select map_id,configuration#>'{freeSight,runs}' as runs,
   private.compile_movement_mask(configuration#>'{freeSight,runs}') as pixels
 from public.campaign_map_academy
)
insert into private.movement_mask(map_id,runs,pixels)
 select map_id,runs,pixels from existing where pixels is not null;

CREATE OR REPLACE FUNCTION private.air_ground_for(m public.campaign_maps)
 RETURNS private.air_ground
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare config jsonb; mask jsonb; ppm float8; edges lseg[]; solid polygon[];
 mw int; mh int; free_pixels int4multirange;
begin
 select configuration into config from public.campaign_map_academy where map_id=m.id;
 -- An unconfigured map may still have physical objects. Check the current layer.
 if config is null and not exists(
   select from public.campaign_map_objects o where o.map_id=m.id
    and o.live=(m.objects_initialized_at is not null) and o.movement_blocking
 ) then
   return (m.width,m.height,coalesce((to_jsonb(m)->>'pixels_per_meter')::float8,m.height/45.0),
     array[]::lseg[],array[]::polygon[],null::int,null::int,null::int4multirange);
 end if;
 config=private.passage_config(m.id,config,'movement');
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
   -- Compare the effective runs *after* applying passages. A newly opened door
   -- can extend the mask. Only reuse an equal sequence of runs.
   select c.pixels into free_pixels from private.movement_mask c
    where c.map_id=m.id and c.runs=mask->'runs';
   if not found then
     select range_agg(int4range((r->>0)::int,(r->>0)::int+(r->>1)::int,'[)')) into free_pixels from jsonb_array_elements(mask->'runs') r;
   end if;
 end if;

 return (m.width,m.height,ppm,edges,solid,mw,mh,free_pixels);
end $function$;
