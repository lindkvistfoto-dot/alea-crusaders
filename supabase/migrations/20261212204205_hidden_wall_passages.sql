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
 foreach f in array array['private.place_check_ground(public.campaign_maps,public.adventure_map_figures,jsonb)',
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
