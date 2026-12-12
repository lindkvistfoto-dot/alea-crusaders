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
