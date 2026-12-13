create or replace function private.continue_adventure_summons() returns trigger
language plpgsql security definer set search_path='' as $$
declare a public.combatants; b private.adventure_summons; anchor public.adventure_map_figures;
  bond uuid; hero uuid; last_sr int; left_sr int; finished bool;
begin
 if new.settings->>'origin' is distinct from 'adventure' then return new; end if;
 finished=new.status='completed' and old.status in ('active','paused');
 if not finished and not (new.status='active' and new.round_number>old.round_number) then return new; end if;
 for a in select * from public.combatants where combat_id=new.id and source_type='npc'
   and state->>'summoning_action_id' is not null and state->>'summon_controller'='summoner' loop
   bond=coalesce((a.state->>'summon_bond')::uuid,a.id);
   -- A client-supplied state field is never sufficient to consume or replace
   -- another campaign's figure. Only the server's current binding may return.
   if bond<>a.id and not exists(select from private.adventure_summons l
      join public.combatants prior on prior.id=l.last_actor and prior.source_id=a.source_id
      where l.id=bond and l.campaign=new.campaign_id and l.fighting=new.id) then continue; end if;
   if exists(select from private.adventure_summons l where l.id=bond and l.campaign<>new.campaign_id) then continue; end if;
   last_sr=private.summon_last_round(a);
   if not finished then
     if last_sr<new.round_number and a.status<>'dead' and a.state->>'summon_dismissed' is distinct from 'true' then
       update public.combatants set status='removed',state=state||'{"in_reserve":false,"summon_dismissed":true,"summon_expired":true}' where id=a.id;
       insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
        values(new.id,new.campaign_id,new.round_number,'movement',a.id,'summon_expired',a.name_snapshot||' försvinner när besvärjelsen upphör.','{}',a.visible_to_players);
     end if;
     continue;
   end if;
   if a.status='dead' or (a.status='removed' and a.state->>'in_reserve' is distinct from 'true') or a.current_kp<=0 or a.state->>'summon_dismissed'='true' or last_sr<new.round_number then
     perform private.end_summon(bond);continue;
   end if;
   -- Keep the current unfinished round. Casting itself never adds an extra full SR.
   left_sr=last_sr-new.round_number+1;
   -- Legacy casts added a round, so only they need the historical cap.
   -- New casts already count the first round in their saved last SR.
   if not (a.state ? 'summon_bond') and not (a.state ? 'summon_first_round') and last_sr is not null then
     select least(left_sr,last_sr-coalesce((x.result->>'cast_round')::int,x.round_number)) into left_sr
       from public.combat_actions x where x.combat_id=new.id and x.id::text=a.state->>'summoning_action_id';
   end if;
   with recursive chain as (
     select id,source_type,source_id,state from public.combatants where id=a.id
     union
     select p.id,p.source_type,p.source_id,p.state from chain s join public.combatants p
       on p.id::text=s.state->>'summoner_id' and p.combat_id=new.id
   ) select coalesce(l.caster,case when s.source_type='character' then s.source_id end) into hero
     from chain s left join private.adventure_summons l on l.id::text=s.state->>'summon_bond' and l.campaign=new.campaign_id
     where l.caster is not null or s.source_type='character' limit 1;
   insert into private.adventure_summons(id,campaign,caster,last_actor,remaining,visible)
     values(bond,new.campaign_id,hero,a.id,case when left_sr is not null then greatest(1,left_sr) end,a.visible_to_players)
     on conflict(id) do update set fighting=null,last_actor=excluded.last_actor,remaining=excluded.remaining,visible=excluded.visible
     returning * into b;
   update public.adventure_map_figures set player_visible=b.visible where id=b.id and player_visible is distinct from b.visible;
   if new.settings->>'position_scope'='battle' or a.state->>'in_reserve'='true' then
     if exists(select from public.adventure_map_figures where id=b.id and session_id=new.session_id) then continue; end if;
     select * into anchor from public.adventure_map_figures where session_id=new.session_id and character_id=b.caster;
     if found then perform private.place_summon(b,new.session_id,anchor.map_id,anchor.q,anchor.r,true); end if;
   else
     if not exists(select from public.adventure_map_figures where id=b.id and session_id=new.session_id
       and map_id=new.map_id and q=a.q and r=a.r) then
       perform private.place_summon(b,new.session_id,new.map_id,a.q,a.r,true);
     end if;
   end if;
 end loop;
 return new;
end $$;
