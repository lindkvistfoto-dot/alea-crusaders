create or replace function public.play_prepared_adventure_encounter(
  p_campaign uuid,p_session uuid,p_map uuid,p_revision integer,p_scene uuid,p_actors jsonb,p_smi jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare fight uuid; b private.adventure_summons; hero public.combatants; a public.combatants;
  m public.campaign_maps; f public.adventure_map_figures; d record; placed boolean; actor_id uuid;
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan starta striden.' using errcode='42501';
  end if;
  select * into m from public.campaign_maps where id=p_map and campaign_id=p_campaign;
  perform 1 from public.campaign_map_settings where campaign_id=p_campaign and active_map_id=p_map for share;
  if not found then raise exception 'Gör kartan aktuell före Play.'; end if;
  fight:=public.open_prepared_adventure_encounter(p_campaign,p_session,p_map,p_revision,p_scene,p_actors);
  for b in select * from private.adventure_summons where campaign=p_campaign and fighting is null order by id for update loop
    select * into hero from public.combatants where combat_id=fight and source_type='character' and source_id=b.caster;
    if not found then continue; end if;
    select * into strict a from public.combatants where id=b.last_actor;
    b.visible=coalesce((select player_visible from public.adventure_map_figures where id=b.id),b.visible)
      and hero.visible_to_players;
    placed=false;f.q=hero.q;f.r=hero.r;
    for d in select hero.q+dx q,hero.r+dy r from (values (1,0),(0,1),(-1,1),(-1,0),(0,-1),(1,-1)) delta(dx,dy) loop
      if exists(select from public.combatants t where t.combat_id=fight and t.q=d.q and t.r=d.r and t.status<>'removed')
         or exists(select from public.combat_hexes h where h.combat_id=fight and h.q=d.q and h.r=d.r and h.movement_mode='blocked') then continue; end if;
      begin
        perform private.adventure_check_path(m,f,jsonb_build_array(jsonb_build_array(d.q,d.r)));
        f.q=d.q;f.r=d.r;placed=true;exit;
      exception when raise_exception then null;
      end;
    end loop;
    actor_id=gen_random_uuid();
    insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,
      name_snapshot,side,controller_user_id,q,r,flying,visible_to_players,current_kp,max_kp,current_psy,max_psy,
      movement_max,movement_remaining,status,state,sort_order)
    values(actor_id,fight,p_campaign,'npc',a.source_id,'summon:'||(a.state->>'summoning_action_id')||':'||b.id,
      a.name_snapshot,hero.side,hero.controller_user_id,f.q,f.r,a.flying,b.visible,a.current_kp,a.max_kp,a.current_psy,a.max_psy,
      a.movement_max,a.movement_max,case when placed then 'active' else 'removed' end,
      (a.state-'initiative_rank'-'initiative_roll'-'initiative_total')||jsonb_build_object('summon_bond',b.id,
        'summoner_id',hero.id,'in_reserve',not placed,'summon_last_round',b.remaining),a.sort_order);
    update private.adventure_summons set fighting=fight where id=b.id;
    if placed and b.visible then p_smi=p_smi||jsonb_build_object(actor_id,coalesce((a.state->>'smi')::numeric,0)); end if;
  end loop;
  -- Insert hooks restore authoritative vitals and can mark a visible actor dead.
  -- Drop only confirmed ineligible actors of this fight. Keep the existing
  -- verifier for missing/unknown IDs, invalid SMI, permissions and empty starts.
  if jsonb_typeof(p_smi)='object' then
    p_smi:=p_smi-array(
      select id::text from public.combatants
       where combat_id=fight and campaign_id=p_campaign
         and (visible_to_players is not true or state->'in_reserve'='true'::jsonb
              or status in ('removed','dead') or q is null or r is null)
    );
  end if;
  perform public.roll_prepared_adventure_opening_initiative(fight,p_smi);
  return fight;
end $$;
