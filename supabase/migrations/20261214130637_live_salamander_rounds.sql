-- LIVE has no separate place-map footprint column. The existing summon bond
-- points to the authoritative combatant, including grade, shape and facing.
-- Preserve the installed wall, floor-mask, object and map-boundary checks.
do $copy$
declare original text;
begin
 if to_regprocedure('private.salamander_ground(public.campaign_maps,public.adventure_map_figures,jsonb)') is not null then
   raise exception 'Unexpected existing ground validator';
 end if;
 original:=pg_get_functiondef('private.adventure_check_path(public.campaign_maps,public.adventure_map_figures,jsonb)'::regprocedure);
 execute replace(original,'FUNCTION private.adventure_check_path(','FUNCTION private.salamander_ground(');
end $copy$;
revoke all on function private.salamander_ground(public.campaign_maps,public.adventure_map_figures,jsonb)
 from public,anon,authenticated;

-- Validate the swept area of a moving figure. During separate-board placement
-- use that battle's occupancy. Ordinary combat movement already checks actors
-- and combat_hexes in alea_move_multhex. Exploration checks map figures here.
create function private.salamander_clearance(m public.campaign_maps,f public.adventure_map_figures,
 route jsonb,fp jsonb,fight uuid default null) returns void
 language plpgsql stable security invoker set search_path='' as $fn$
declare piece public.adventure_map_figures; d record; shifted jsonb;
 shape text:=coalesce(fp->>'shape','single'); facing int:=coalesce((fp->>'facing')::int,0);
begin
 for d in select * from public.alea_footprint_cells(0,0,shape,facing) loop
   piece:=f;
   piece.q:=f.q+d.q;
   piece.r:=f.r+d.r;
   select jsonb_agg(jsonb_build_array((p->>0)::int+d.q,(p->>1)::int+d.r) order by n)
     into shifted from jsonb_array_elements(route) with ordinality t(p,n);
   perform private.salamander_ground(m,piece,shifted);
   if fight is not null then
     if exists(select from public.combatants a cross join lateral
        public.alea_footprint_cells(a.q,a.r,public.alea_footprint_shape(a.state,a.name_snapshot),
           coalesce((a.state#>>'{footprint,facing}')::int,0)) occ
        where a.combat_id=fight and a.status<>'removed'
          and exists(select from jsonb_array_elements(shifted) x where x=jsonb_build_array(occ.q,occ.r)))
       or exists(select from public.combat_hexes h where h.combat_id=fight and h.movement_mode='blocked'
          and exists(select from jsonb_array_elements(shifted) x where x=jsonb_build_array(h.q,h.r))) then
       raise exception 'Färdvägen är blockerad.';
     end if;
   elsif f.id is not null and exists(
     select from public.adventure_map_figures a
     left join private.adventure_summons bond on bond.id=a.id and bond.campaign=m.campaign_id
     left join public.combatants actor on actor.id=bond.last_actor and actor.campaign_id=bond.campaign
     cross join lateral public.alea_footprint_cells(a.q,a.r,coalesce(actor.state#>>'{footprint,shape}','single'),
        coalesce((actor.state#>>'{footprint,facing}')::int,0)) occ
     where a.map_id=m.id and a.session_id=f.session_id and a.id<>f.id
       and exists(select from jsonb_array_elements(shifted) x where x=jsonb_build_array(occ.q,occ.r))
   ) then raise exception 'Färdvägen är blockerad.';
   end if;
 end loop;
 -- A thin wall may run between two occupied hexes without touching either
 -- centre. Trace each interior edge of the triangle or diamond at every step.
 if shape in ('diamond4','triangle3') then
   for d in select (p->>0)::int q,(p->>1)::int r from jsonb_array_elements(route) p loop
     piece.q:=d.q; piece.r:=d.r;
     select jsonb_agg(jsonb_build_array(c.q,c.r) order by t.n) into shifted
       from public.alea_footprint_cells(d.q,d.r,shape,facing) with ordinality c(q,r,i)
       join (values (2,1),(3,2),(4,3),(2,4),(1,5),(3,6)) t(i,n) on t.i=c.i
       where shape='diamond4' or t.n in (1,2,5);
     perform private.salamander_ground(m,piece,shifted);
   end loop;
 end if;
end $fn$;
revoke all on function private.salamander_clearance(public.campaign_maps,public.adventure_map_figures,jsonb,jsonb,uuid)
 from public,anon,authenticated;

create or replace function private.adventure_check_path(m public.campaign_maps,f public.adventure_map_figures,route jsonb)
 returns void language plpgsql stable security invoker set search_path='' as $fn$
declare fp jsonb;
begin
 if f.id is null or not exists(
   select from private.adventure_summons b join public.combatants a on a.id=b.last_actor
   where b.campaign=m.campaign_id and a.state#>>'{footprint,shape}' in ('diamond4','triangle3')
 ) then
   perform private.salamander_ground(m,f,route);
   return;
 end if;
 select a.state->'footprint' into fp from private.adventure_summons b
   join public.combatants a on a.id=b.last_actor and a.campaign_id=b.campaign
   where b.id=f.id and b.campaign=m.campaign_id;
 perform private.salamander_clearance(m,f,route,fp);
end $fn$;
revoke all on function private.adventure_check_path(public.campaign_maps,public.adventure_map_figures,jsonb)
 from public,anon,authenticated;

-- Keep existing RPCs, visibility checks, initiative filtering and permissions.
do $migration$
declare patch record; src text;
begin
 for patch in select * from (values
 ('public.alea_footprint_cells(integer,integer,text,integer)', $s$'triangle3','line3'$s$, $s$'triangle3','diamond4','line3'$s$),
 ('public.alea_footprint_cells(integer,integer,text,integer)', $s$(0,0,'triangle3')$s$,
  $s$(0,0,'diamond4'),(1,0,'diamond4'),(0,1,'diamond4'),(1,1,'diamond4'),
    (0,0,'triangle3')$s$),
 ('public.alea_footprint_shape(jsonb,text)', $s$'triangle3','line3'$s$, $s$'triangle3','diamond4','line3'$s$),
 ('private.adventure_companions(uuid,uuid,text,jsonb)',
  $s$'template',n.npc_key,'pose',pose.image_path$s$,
  $s$'template',n.npc_key,'pose',pose.image_path,'grade',a.state->'effect_grade',
     'footprint',case when a.state->'footprint' is not null then jsonb_build_object(
       'shape',a.state#>'{footprint,shape}','facing',a.state#>'{footprint,facing}') end$s$),
 ('private.continue_adventure_summons()',
  $s$if not (a.state ? 'summon_bond') and last_sr is not null then$s$,
  $s$if not (a.state ? 'summon_bond') and not (a.state ? 'summon_first_round') and last_sr is not null then$s$),
 ('public.play_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb)',
  $s$perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(d.q,d.r)));$s$,
  $s$perform private.salamander_clearance(m,f,jsonb_build_array(jsonb_build_array(d.q,d.r)),a.state->'footprint',fight);$s$),
 ('public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)',
  $s$perform private.adventure_check_path(m,f,route);$s$,
  $s$if c.state->>'summon_template_key'='eldsalamander_frammanad' and c.state#>>'{footprint,shape}' in ('triangle3','diamond4') then
    f.id:=null;
    perform private.salamander_clearance(m,f,route,c.state->'footprint');
  else
    perform private.adventure_check_path(m,f,route);
  end if;$s$)
 ) changes(signature,needle,replacement) loop
   src:=pg_get_functiondef(patch.signature::regprocedure);
   if array_length(string_to_array(src,patch.needle),1) is distinct from 2 then
     raise exception 'Unexpected LIVE routine definition for %',patch.signature;
   end if;
   execute replace(src,patch.needle,patch.replacement);
 end loop;
end $migration$;
