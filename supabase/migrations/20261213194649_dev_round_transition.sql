-- Ordinary DEV adventure rounds. Keep the existing phase boundary so the
-- expiry trigger and the GM's effect refresh precede all new initiative dice.
create function public.dev_round_transition(p_fight uuid,p_round integer,p_actor uuid,
  p_initiative jsonb default null,p_roster jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  f public.combat_instances; a public.combatants;
  eligible uuid[]; actual uuid[]; ranked uuid[]; r jsonb;
  i integer:=0; last_total numeric; last_smi numeric;
  smi numeric; die integer; total numeric; first_id uuid;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select * into strict f from public.combat_instances where id=p_fight for update;
  if (private.is_campaign_gm(f.campaign_id) or private.is_admin()) is not true then
    raise insufficient_privilege;
  end if;
  if f.status is distinct from 'active' or f.settings->>'origin' is distinct from 'adventure'
    or f.round_number is distinct from p_round or f.active_responder_id is not null then
    raise exception 'Striden har ändrats. Läs om ronden.';
  end if;
  if p_initiative is null then
    if f.phase is distinct from 'movement' or p_actor is null or f.active_actor_id is distinct from p_actor
       or p_roster is not null then raise exception 'Turen har ändrats.'; end if;
    update public.combatants set movement_remaining=greatest(0,movement_max),updated_at=clock_timestamp()
      where combat_id=f.id and campaign_id=f.campaign_id and visible_to_players
        and status not in ('dead','removed') and state->'in_reserve' is distinct from 'true'::jsonb
        and movement_remaining is distinct from greatest(0,movement_max);
    update public.combat_instances set active_actor_id=null,active_responder_id=null,round_number=p_round+1,
      phase='initiative',initiative='{"formula":"SMI+1T10","status":"pending","rolled_at":null,"order":[],"results":[]}',
      updated_at=clock_timestamp() where id=f.id returning * into strict f;
  else
    if f.phase is distinct from 'initiative' or f.active_actor_id is not null or p_actor is not null
      or f.initiative->>'status' is distinct from 'pending'
      or p_initiative->>'status' is distinct from 'resolved'
      or p_initiative->>'formula' is distinct from 'SMI+1T10'
      or jsonb_typeof(p_initiative->'results') is distinct from 'array'
      or jsonb_typeof(p_initiative->'order') is distinct from 'array'
      or jsonb_typeof(p_roster) is distinct from 'object' then
      raise exception 'Initiativet är redan avgjort eller underlaget saknas.';
    end if;
    eligible='{}'; ranked='{}'; actual='{}';
    for a in select * from public.combatants where combat_id=f.id and campaign_id=f.campaign_id
             order by id for update loop
      if (p_roster->>a.id::text)::timestamptz is distinct from a.updated_at or a.updated_at is null then
        raise exception 'Deltagarna har ändrats. Läs om striden.';
      end if;
      actual=array_append(actual,a.id);
      if a.visible_to_players and a.status not in ('dead','removed') and
         a.state->'in_reserve' is distinct from 'true'::jsonb then
        eligible=array_append(eligible,a.id);
      end if;
    end loop;
    if (select count(*) from jsonb_object_keys(p_roster))<>cardinality(actual)
      or jsonb_array_length(p_initiative->'results')<>cardinality(eligible)
      or jsonb_array_length(p_initiative->'order')<>cardinality(eligible) then
      raise exception 'Fel antal deltagare.';
    end if;
    for r in select value from jsonb_array_elements(p_initiative->'results') loop
      i=i+1;
      smi=(r->>'smi')::numeric; die=(r->>'die')::integer; total=(r->>'total')::numeric;
      if (r->>'combatant_id')::uuid is null or not ((r->>'combatant_id')::uuid=any(eligible))
        or (r->>'combatant_id')::uuid=any(ranked)
        or p_initiative->'order'->>(i-1) is distinct from r->>'combatant_id'
        or (r->>'rank')::integer is distinct from i or smi is null or smi<0
        or die is null or die not between 1 and 10 or total is distinct from smi+die
        or total>last_total or (total=last_total and smi>last_smi) then
        raise exception 'Ogiltig initiativordning.';
      end if;
      ranked=array_append(ranked,(r->>'combatant_id')::uuid);
      last_total=total; last_smi=smi;
      update public.combatants set sort_order=i-1,state=state||jsonb_build_object(
        'initiative_roll',die,'initiative_total',total,'initiative_rank',i),updated_at=clock_timestamp()
        where combat_id=f.id and id=ranked[i] returning * into strict a;
      insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
        values(f.id,f.campaign_id,p_round,'initiative',a.id,'initiative',
          format('#%s %s · SMI %s + T10 %s = %s',i,a.name_snapshot,smi,die,total),
          jsonb_build_object('rank',i,'smi',smi,'die',die,'total',total,'color',r->>'color','formula','SMI+1T10'),true);
    end loop;
    update public.combatants set state=state-'initiative_rank'-'initiative_roll'-'initiative_total',
      sort_order=1000+sort_order,updated_at=clock_timestamp()
      where combat_id=f.id and id=any(actual) and not(id=any(ranked))
        and state ?| array['initiative_rank','initiative_roll','initiative_total'];
    first_id=ranked[1];
    update public.combat_instances set initiative=p_initiative,active_actor_id=first_id,phase='movement',
      updated_at=clock_timestamp() where id=f.id returning * into strict f;
  end if;
  return jsonb_build_object('id',f.id,'round',f.round_number,'phase',f.phase,'actor',f.active_actor_id,
     'order',f.initiative->'order');
end $$;
revoke all on function public.dev_round_transition(uuid,integer,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.dev_round_transition(uuid,integer,uuid,jsonb,jsonb) to authenticated;
