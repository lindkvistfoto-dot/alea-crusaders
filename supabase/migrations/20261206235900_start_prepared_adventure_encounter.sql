-- Prepared combat uses combatant coordinates only. Nothing writes to the
-- exploration map or its figure positions. Existing on-map encounters keep their old path.
create function public.start_prepared_adventure_encounter(
  p_campaign uuid,p_session uuid,p_map uuid,p_revision integer,p_scene uuid,p_actors jsonb,p_initiative jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  m public.campaign_maps; f public.adventure_map_figures; d private.adventure_battle_preparations;
  actor jsonb; placed jsonb; fight uuid; first_actor uuid; ppm double precision;
  source_id uuid; kind text; actor_name text; actor_owner uuid;
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan starta striden.' using errcode='42501';
  end if;
  perform 1 from public.game_sessions s where s.id=p_session and s.campaign_id=p_campaign and s.status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
  perform private.lock_adventure_encounter_slot(p_session);
  if exists(select from public.combat_instances i where i.session_id=p_session and i.campaign_id=p_campaign
       and i.settings->>'origin'='adventure' and i.status in ('setup','active','paused')) then
    raise exception 'Det finns redan en öppen strid i spelmötet.';
  end if;
  select * into m from public.campaign_maps where id=p_map and campaign_id=p_campaign;
  if not found then raise exception 'Stridskartan tillhör inte kampanjen.'; end if;
  -- Initial separate-map renderer may show the whole raster. Do not send an
  -- unrevealed background or its geometry to players under that contract.
  if m.player_visible is not true or m.fully_revealed is not true then
    raise exception 'Dela och visa hela stridskartan för spelarna innan du startar på en separat karta.';
  end if;
  select * into d from private.adventure_battle_preparations
   where campaign_id=p_campaign and session_id=p_session and map_id=p_map for share;
  if not found or p_revision is distinct from d.revision then raise exception 'Läs om sparad uppställning före start.'; end if;
  if jsonb_typeof(p_actors) is distinct from 'array' or jsonb_array_length(p_actors)=0
     or jsonb_array_length(p_actors)<>jsonb_array_length(d.figures)
     or (select count(distinct value->>'figure_id') from jsonb_array_elements(p_actors))<>jsonb_array_length(d.figures) then
    raise exception 'Stridens figurer måste matcha den sparade uppställningen.';
  end if;
  if not exists(select from jsonb_array_elements(d.figures) v where v->>'kind'='character' and v->'player_visible'='true') then
    raise exception 'Placera minst en synlig rollperson före start.';
  end if;
  if exists(
    select from public.combatants c
    join public.combat_instances i on i.id=c.combat_id and i.campaign_id=p_campaign
    where c.campaign_id=p_campaign and c.source_type='character' and c.side='heroes'
      and i.status in ('setup','active','paused')
      and exists(select from jsonb_array_elements(d.figures) staged(value)
                 where staged.value->>'kind'='character' and staged.value->>'source_id'=c.source_id::text)
  ) then raise exception 'En rollperson deltar redan i en öppen strid i kampanjen.'; end if;
  if p_scene is not null and not exists(select from public.campaign_combat_scenes where id=p_scene and map_id=p_map and campaign_id=p_campaign) then
    raise exception 'Stridsscenen hör inte till den här kartan.';
  end if;
  select (configuration->>'pixelsPerMeter')::double precision into ppm from public.campaign_map_academy where map_id=p_map;
  ppm=coalesce(ppm,m.pixels_per_meter,m.height/45.0);
  if not (ppm>0 and ppm<'Infinity'::double precision) then raise exception 'Ogiltig kartkalibrering.'; end if;

  fight=gen_random_uuid();
  insert into public.combat_instances(id,campaign_id,session_id,map_id,name,status,round_number,phase,initiative,settings,started_by,started_at)
  values(fight,p_campaign,p_session,p_map,m.name,'active',1,'movement',p_initiative,
    jsonb_build_object('origin','adventure','position_scope','battle','adventure_scene',p_scene,'rows',m.height/(1.5*ppm),'hex_scale',1),auth.uid(),now());
  for actor in select value from jsonb_array_elements(p_actors) loop
    select value into strict placed from jsonb_array_elements(d.figures) where value->>'id'=actor->>'figure_id';
    source_id=(placed->>'source_id')::uuid;kind=placed->>'kind';actor_owner=null;
    f.q=(placed->>'q')::int;f.r=(placed->>'r')::int;
    perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(f.q,f.r)));
    if kind in ('character','npc_character') then
      select name,owner_id into actor_name,actor_owner from public.characters
       where id=source_id and campaign_id=p_campaign and is_npc=(kind='npc_character') for share;
    elsif kind='npc' then
      select name into actor_name from public.campaign_npcs where id=source_id and campaign_id=p_campaign and active for share;
    elsif kind='monster' then
      select name into actor_name from public.campaign_monsters where id=source_id and campaign_id=p_campaign and active for share;
    else raise exception 'En figur har ogiltig typ.'; end if;
    if not found then raise exception 'En figur finns inte längre i kampanjens register.'; end if;
    insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,
      name_snapshot,side,controller_user_id,q,r,flying,visible_to_players,current_kp,max_kp,current_psy,max_psy,
      movement_max,movement_remaining,status,state,sort_order)
    values((actor->>'id')::uuid,fight,p_campaign,case when kind='npc_character' then 'character' else kind end,source_id,placed->>'id',
      actor_name,case kind when 'character' then 'heroes' when 'monster' then 'enemies' else 'neutral' end,
      case when kind='character' then actor_owner end,f.q,f.r,coalesce((actor->>'flying')::boolean,false),(placed->>'player_visible')::boolean,
      (actor->>'current_kp')::int,(actor->>'max_kp')::int,(actor->>'current_psy')::int,(actor->>'max_psy')::int,
      (actor->>'movement_max')::numeric,(actor->>'movement_max')::numeric,'active',actor->'state',(actor->>'sort_order')::int);
  end loop;
  if p_scene is not null then
    insert into public.combat_hexes(combat_id,campaign_id,q,r,movement_mode,sight_mode,movement_cost,notes)
    select fight,p_campaign,h.q,h.r,h.movement_mode,h.sight_mode,h.movement_cost,h.notes
      from public.campaign_combat_scene_hexes h where h.scene_id=p_scene;
  end if;
  select id into first_actor from public.combatants
    where combat_id=fight and id=(p_initiative->'order'->>0)::uuid and visible_to_players;
  if not found then raise exception 'Initiativet saknar en synlig första kombattant.'; end if;
  update public.combat_instances set active_actor_id=first_actor where id=fight;
  return fight;
end $$;
revoke all on function public.start_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.start_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb) to authenticated;

create or replace function private.follow_adventure_combatant() returns trigger
language plpgsql security definer set search_path='' as $$
declare instance public.combat_instances; f public.adventure_map_figures; m public.campaign_maps;
begin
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
  if i.settings->>'position_scope'='battle' then
    f.q=c.q;f.r=c.r;
  else
    select * into strict f from public.adventure_map_figures where id=c.source_instance_key::uuid
      and map_id=i.map_id and session_id=i.session_id for update;
  end if;
  if (f.q,f.r) is distinct from (p_from_q,p_from_r) then raise exception 'Figuren har flyttats.'; end if;
  select * into strict m from public.campaign_maps where id=i.map_id;
  select jsonb_agg(jsonb_build_array(h->'q',h->'r') order by step) into route
    from jsonb_array_elements(p_path) with ordinality cells(h,step);
  perform private.adventure_check_path(m,f,route);
  perform set_config('alea.adventure_path_actor',c.id::text,true);
  result=public.alea_move_multhex(c.id,p_from_q,p_from_r,p_expected_remaining,p_path);
  perform set_config('alea.adventure_path_actor','',true);
  return result;
end $$;

create or replace function public.set_adventure_encounter_paused(p_encounter uuid,p_paused boolean)
returns void language plpgsql security definer set search_path='' as $$
declare i public.combat_instances;
begin
  select * into strict i from public.combat_instances where id=p_encounter
    and settings->>'origin'='adventure' for update;
  if (private.is_campaign_gm(i.campaign_id) or private.is_admin()) is not true then
    raise exception 'Endast SL kan pausa eller återuppta striden.' using errcode='42501';
  end if;
  if p_paused is null or i.status not in ('active','paused') then raise exception 'Striden är avslutad.'; end if;
  if (i.status='paused')=p_paused then return; end if;
  if not p_paused and i.settings->>'position_scope' is distinct from 'battle' then
    perform 1 from public.adventure_map_figures where session_id=i.session_id and map_id=i.map_id for update;
    update public.combatants c set q=f.q,r=f.r from public.adventure_map_figures f
      where c.combat_id=i.id and c.source_instance_key=f.id::text and f.session_id=i.session_id
        and f.map_id=i.map_id and (c.q,c.r) is distinct from (f.q,f.r);
  end if;
  update public.combat_instances set status=case when p_paused then 'paused' else 'active' end where id=i.id;
  update public.adventure_hex_state set epoch=epoch+1 where map_id=i.map_id and session_id=i.session_id;
end $$;

create or replace function private.guard_adventure_encounter_slot() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.settings->>'origin' is distinct from 'adventure' or new.session_id is null
    or new.status not in ('setup','active','paused') then return new; end if;
 if tg_op='UPDATE' then
  if new.session_id=old.session_id and new.map_id=old.map_id
     and old.settings->>'origin'='adventure' and new.status=old.status then return new; end if;
  if old.status='active' and new.status='paused' and new.session_id=old.session_id
     and new.map_id=old.map_id and old.settings->>'origin'='adventure' then return new; end if;
 end if;
 perform private.lock_adventure_encounter_slot(new.session_id);
 if exists(select from public.combat_instances i where i.session_id=new.session_id and i.id<>new.id
     and i.settings->>'origin'='adventure' and i.status in ('setup','active','paused')) then
  raise exception 'Det finns redan en öppen strid i spelmötet. Avsluta den innan nästa strid startas.';
 end if;
 if tg_op='UPDATE' and new.status='active' and old.status='paused'
      and new.settings->>'position_scope' is distinct from 'battle' then
  if not exists(select from public.campaign_map_settings s where s.campaign_id=new.campaign_id
                and s.active_map_id=new.map_id) then
   raise exception 'Gör stridens karta aktuell innan du återupptar striden.';
  end if;
  if exists(select from public.combatants c join public.characters ch on ch.id=c.source_id
     and ch.campaign_id=new.campaign_id and not ch.is_npc
     where c.combat_id=new.id and c.source_type='character'
     and not exists(select from public.adventure_map_figures f where f.id::text=c.source_instance_key
      and f.character_id=ch.id and f.session_id=new.session_id and f.map_id=new.map_id)) then
   raise exception 'En eller flera rollpersoner saknas på stridens karta. Avsluta striden och använd kartövergången för att samla gruppen.';
  end if;
 end if;
 return new;
end $$;
