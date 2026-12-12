-- Extend the existing shared footprint and companion routines in place.
-- Keep their security modes, grants, visibility predicates and duration rules.
-- Abort atomically if an upstream edit moved any insertion point.
do $migration$
declare patch record; src text;
begin
 for patch in select * from (values
 ('public.alea_footprint_cells(integer,integer,text,integer)', $s$'triangle3','line3'$s$, $s$'triangle3','diamond4','line3'$s$),
 ('public.alea_footprint_cells(integer,integer,text,integer)', $s$(0,0,'triangle3')$s$,
  $s$(0,0,'diamond4'),(1,0,'diamond4'),(0,1,'diamond4'),(1,1,'diamond4'),
    (0,0,'triangle3')$s$),
 ('public.alea_footprint_shape(jsonb,text)', $s$'triangle3','line3'$s$, $s$'triangle3','diamond4','line3'$s$),
 ('private.place_errors(public.campaign_maps,jsonb)', $s$'triangle3','line3'$s$, $s$'triangle3','diamond4','line3'$s$),
 ('private.place_summon(private.adventure_summons,uuid,uuid,integer,integer,boolean)',
  'gender,q,r,player_visible)', 'gender,q,r,player_visible,footprint)'),
 ('private.place_summon(private.adventure_summons,uuid,uuid,integer,integer,boolean)',
  'x+pos.q,y+pos.r,b.visible)', $s$x+pos.q,y+pos.r,b.visible,a.state->'footprint')$s$),
 ('private.adventure_companions(uuid,uuid,text,jsonb)',
  $s$'template',n.npc_key,'pose',pose.image_path$s$,
  $s$'template',n.npc_key,'pose',pose.image_path,'grade',a.state->'effect_grade'$s$),
 -- Also check multi-cell occupants on older exploration maps.
 ('private.adventure_check_path(public.campaign_maps,public.adventure_map_figures,jsonb)',
  'if board is null or f.id is null then',
  $s$if f.id is null or (board is null and coalesce(f.footprint->>'shape','single')='single' and not exists(
    select from public.adventure_map_figures a where a.map_id=m.id and a.session_id=f.session_id and a.footprint->>'shape' <> 'single')) then$s$),
 ('private.place_position_guard()',
  'if exists(select from private.place_maps where map_id=new.map_id and enabled) then',
  $s$if new.footprint->>'shape' <> 'single' or exists(select from public.adventure_map_figures a
    where a.map_id=new.map_id and a.session_id=new.session_id and a.footprint->>'shape' <> 'single')
    or exists(select from private.place_maps where map_id=new.map_id and enabled) then$s$)
 ) changes(signature,needle,replacement)
 loop
   src:=pg_get_functiondef(patch.signature::regprocedure);
   if array_length(string_to_array(src,patch.needle),1)<>2 then
     raise exception 'Unexpected definition of %',patch.signature;
   end if;
   execute replace(src,patch.needle,patch.replacement);
 end loop;
end $migration$;
