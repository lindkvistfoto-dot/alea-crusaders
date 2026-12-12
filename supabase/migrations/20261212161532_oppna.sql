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
