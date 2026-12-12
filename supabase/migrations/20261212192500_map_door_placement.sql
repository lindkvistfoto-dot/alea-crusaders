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
