-- A validated order and its receipt commit in the same transaction. The
-- old mailbox stays the sole fallback for decisions that need a GM.
create function private.turn_checkpoint(f public.combat_instances) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('version',2,'turn_start',true,'captured_at',clock_timestamp(),'combat_id',f.id,
   'actor_id',f.active_actor_id,'actor_name',(select name_snapshot from public.combatants where id=f.active_actor_id),
   'round_number',f.round_number,'phase',f.phase,'active_actor_id',f.active_actor_id,
   'active_responder_id',f.active_responder_id,'initiative',f.initiative,'area_effects','[]'::jsonb,
   'combatants',(select jsonb_agg(jsonb_build_object('id',a.id,'q',a.q,'r',a.r,'flying',a.flying,
     'visible_to_players',a.visible_to_players,'current_kp',a.current_kp,'current_psy',a.current_psy,
     'movement_remaining',a.movement_remaining,'status',a.status,'action_plan',coalesce(a.action_plan,'[]'::jsonb),
     'state',a.state) order by a.sort_order,a.id) from public.combatants a where a.combat_id=f.id),
   'actions',(select coalesce(jsonb_agg(to_jsonb(a)-'created_at'-'updated_at' order by a.round_number desc,a.sequence,a.id),'[]')
     from public.combat_actions a where a.combat_id=f.id and (a.round_number>=greatest(1,f.round_number-1)
       or (a.action_type='parry' and a.status='resolved' and a.result#>>'{shield_durability,destroyed}'='true'))),
   'log_max_id',(select coalesce(max(id),0) from public.combat_log where combat_id=f.id),
   'area_event_max_id',(select coalesce(max(id),0) from public.combat_area_events where combat_id=f.id))
$$;
revoke all on function private.turn_checkpoint(public.combat_instances) from public,anon,authenticated;

-- No client costs, statistics, character patches or results are applied.
-- Use the installed LIVE path guard and footprint rules. No flight,
-- place-specific storage or test-campaign functions are required.
create function private.turn_walk(f public.combat_instances,c public.combatants,cmd jsonb)
returns boolean language plpgsql set search_path='' as $$
declare
 m public.campaign_maps; fig public.adventure_map_figures; selected public.combat_actions;
 route jsonb:=cmd->'path'; point jsonb; path jsonb;
 x int:=c.q; y int:=c.r; nx int; ny int; price int:=0; spent numeric;
begin
 if c.flying or cmd->>'overflight'='true'
    or public.alea_footprint_shape(c.state,c.name_snapshot)<>'single'
    or exists(select from public.combat_log where combat_id=f.id and event_type='gm_hex_trigger'
      and details->>'trigger_status'='armed') then return false;end if;
 select * into strict m from public.campaign_maps where id=f.map_id and campaign_id=f.campaign_id and player_visible for share;
 if f.settings->>'position_scope'='battle' then fig.q:=c.q;fig.r:=c.r;
 else
   select * into strict fig from public.adventure_map_figures where id::text=c.source_instance_key
    and campaign_id=f.campaign_id and map_id=f.map_id and session_id=f.session_id and player_visible
    and (q,r)=(c.q,c.r) for update;
 end if;
 if (jsonb_array_length(route) between 1 and 160 and cmd->'q'=route->-1->0 and cmd->'r'=route->-1->1
     and c.movement_remaining>0 and c.movement_remaining<=c.movement_max) is not true then raise exception 'Route';end if;
 path:=jsonb_build_array(jsonb_build_array(x,y))||route;
 if private.adventure_motion_visible(f.id,c.id,path) is not true or
    (select count(distinct value) from jsonb_array_elements(path))<>jsonb_array_length(path) then raise exception 'Path';end if;
 for point in select value from jsonb_array_elements(route) loop
   if (jsonb_array_length(point)=2 and jsonb_typeof(point->0)='number' and jsonb_typeof(point->1)='number'
      and point->>0 ~ '^-?[0-9]{1,6}$' and point->>1 ~ '^-?[0-9]{1,6}$') is not true then raise exception 'Cell';end if;
   nx:=(point->>0)::int;ny:=(point->>1)::int;
   if greatest(abs(nx-x),abs(ny-y),abs(nx-x+ny-y))<>1 then raise exception 'Edge';end if;
   if exists(select from public.combat_hexes h where h.combat_id=f.id and h.q=nx and h.r=ny
      and (h.movement_mode='blocked' or coalesce(h.notes,'') ~* '(^|[[:space:],;|])(wall|vägg|mur)($|[[:space:],;|])'))
      or exists(select from public.combatants a cross join lateral public.alea_footprint_cells(
          a.q,a.r,public.alea_footprint_shape(a.state,a.name_snapshot),coalesce((a.state#>>'{footprint,facing}')::int,0)) pos
          where a.combat_id=f.id and a.id<>c.id and a.status<>'removed' and pos.q=nx and pos.r=ny)
      then raise exception 'Blocked';end if;
   price:=price+case when exists(select from public.combat_hexes h
      where h.combat_id=f.id and h.q=nx and h.r=ny and h.movement_mode='difficult') then 2 else 1 end;
   x:=nx;y:=ny;
 end loop;
 perform private.adventure_check_path(m,fig,route);
 if (price>0 and cmd->'cost'=to_jsonb(price) and price<=c.movement_remaining) is not true then raise exception 'Cost';end if;
 spent:=c.movement_max-c.movement_remaining+price;
 select * into selected from public.combat_actions where combat_id=f.id and combatant_id=c.id
   and round_number=f.round_number and slot_key='primary' and status<>'cancelled';
 if spent>floor(c.movement_max/2.0) then
   if selected.id is not null then
     if (selected.action_type='move' and selected.source_data->>'action_key'='move_full') is not true then raise exception 'Action';end if;
     update public.combat_actions set result=jsonb_build_object('movement_spent',spent,'wait_rest_of_turn',true),
       updated_at=clock_timestamp() where id=selected.id;
   else
     insert into public.combat_actions(combat_id,campaign_id,combatant_id,round_number,phase,action_type,slot_key,
        source_data,status,sequence,result,player_visible,created_by)
     values(f.id,f.campaign_id,c.id,f.round_number,'movement','move','primary',
       '{"action_key":"move_full","label":"Full förflyttning","mode":"full","auto_wait":true}','resolved',
       greatest(0,(c.state->>'initiative_rank')::int-1),jsonb_build_object('movement_spent',spent,'wait_rest_of_turn',true),true,auth.uid());
   end if;
 end if;
 perform set_config('alea.adventure_path_actor',c.id::text,true);
 update public.combatants set q=x,r=y,movement_remaining=movement_remaining-price,updated_at=clock_timestamp() where id=c.id;
 perform set_config('alea.adventure_path_actor','',true);
 perform private.chronicle_walk(f.campaign_id,f.session_id,f.id,f.map_id,f.round_number,c.id,c.source_id,jsonb_array_length(route));
 update public.combat_instances set updated_at=clock_timestamp() where id=f.id;
 perform private.adventure_emit(f.id,c.id,null,'move',path);
 return true;
end $$;
revoke all on function private.turn_walk(public.combat_instances,public.combatants,jsonb) from public,anon,authenticated;

-- End a regular, settled turn. Effects, pending reactions, reinforcements
-- and the decision to close a battle remain with the existing rule engine.
create function private.turn_advance(f public.combat_instances,c public.combatants,previous jsonb)
returns boolean language plpgsql set search_path='' as $$
declare
 ordered uuid[]; idx int; nxt uuid; boundary boolean; results jsonb; next_order jsonb; rolled jsonb;
begin
 if f.initiative->>'status' is distinct from 'resolved' or
    exists(select from public.combatants where combat_id=f.id and state?'summoning_action_id') then return false;end if;
 select array_agg(a.id order by v.n) into ordered from jsonb_array_elements_text(f.initiative->'order')
   with ordinality v(actor,n) join public.combatants a on a.id=v.actor::uuid and a.combat_id=f.id
   where a.campaign_id=f.campaign_id and a.visible_to_players and a.q is not null and a.r is not null
     and a.status not in ('dead','removed') and a.state->>'initiative_rank' is not null
     and a.state->>'in_reserve' is distinct from 'true';
 idx:=array_position(ordered,c.id);
 if idx is null or cardinality(ordered)<>(select count(distinct value) from unnest(ordered) value) then return false;end if;
 boundary:=idx=cardinality(ordered);
 if boundary then
   -- All candidates must still be in the resolved order and visible. A
   -- hidden reserve or special turn cannot enter a player-generated round.
   if not exists(select from public.combatants where combat_id=f.id and side='enemies' and status='active'
         and current_kp>0 and visible_to_players and id=any(ordered))
      or exists(select from public.combatants where combat_id=f.id and status not in ('dead','removed') and
       (id<>all(ordered) or status<>'active' or current_kp<=0 or movement_max is null or campaign_id<>f.campaign_id))
      or exists(select from public.combatant_effects where combat_id=f.id and status='active')
      or exists(select from public.combat_actions where combat_id=f.id and status not in ('cancelled','resolved'))
      then return false;end if;
   -- Same SMI precedence as combatBaseAttribute. One materialized die per actor.
   with dice as materialized (
    select a.id,a.name_snapshot as name,a.sort_order,
      greatest(0,coalesce(ch.data#>>'{base,Smidighet,v}',ch.data#>>'{base,SMI,v}',
        ch.data#>>'{base,Smidighet}',ch.data#>>'{base,SMI}',a.state#>>'{attributes,SMI}',a.state->>'smi','10')::numeric) smi,
      1+floor(random()*10)::int die
    from public.combatants a left join public.characters ch on a.source_type='character'
      and ch.id=a.source_id and ch.campaign_id=f.campaign_id where a.combat_id=f.id and a.id=any(ordered)
   ), ranked as (
     select id as combatant_id,name,smi,die,smi+die as total,
      row_number() over(order by smi+die desc,smi desc,sort_order,name,id) as rank from dice
   )
   select jsonb_agg(to_jsonb(ranked) order by rank),jsonb_agg(combatant_id order by rank)
    into results,next_order from ranked;
   nxt:=(next_order->>0)::uuid;
 else nxt:=ordered[idx+1];end if;
 if not exists(select from private.turn_roster(f.id,auth.uid()) t where t.id=nxt) then return false;end if;
 insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
 values(f.id,f.campaign_id,f.round_number,'movement',c.id,'turn_end',c.name_snapshot||' avslutar draget'||
    case when boundary then ' · SR '||f.round_number||' avslutad' else '' end,
    jsonb_build_object('next_actor_id',case when not boundary then nxt end,'new_round',boundary,
      'round_number',f.round_number+boundary::int),true);
 if boundary then
   f.round_number:=f.round_number+1;
   f.initiative:=jsonb_build_object('formula','SMI+1T10','status','resolved','rolled_at',clock_timestamp(),
     'order',next_order,'results',results);
   for rolled in select value from jsonb_array_elements(results) loop
     update public.combatants set movement_remaining=movement_max,updated_at=clock_timestamp(),
       sort_order=(rolled->>'rank')::int-1,state=state||jsonb_build_object('initiative_roll',rolled->'die',
        'initiative_total',rolled->'total','initiative_rank',rolled->'rank') where id=(rolled->>'combatant_id')::uuid;
     insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
     values(f.id,f.campaign_id,f.round_number,'initiative',(rolled->>'combatant_id')::uuid,'initiative',
       format('#%s %s · SMI %s + T10 %s = %s',rolled->>'rank',rolled->>'name',rolled->>'smi',rolled->>'die',rolled->>'total'),
       (rolled-'name'-'combatant_id')||'{"formula":"SMI+1T10"}',true);
   end loop;
   update public.combatants set state=state-'initiative_rank'-'initiative_roll'-'initiative_total',
     sort_order=1000+sort_order,updated_at=clock_timestamp()
     where combat_id=f.id and id<>all(ordered) and state ?| array['initiative_rank','initiative_roll','initiative_total'];
 end if;
 f.active_actor_id:=nxt;
 update public.combat_instances set active_actor_id=nxt,round_number=f.round_number,initiative=f.initiative,
   updated_at=clock_timestamp(),settings=settings||jsonb_build_object('turn_undo_last',previous,
     'turn_undo_current',private.turn_checkpoint(f)) where id=f.id;
 return true;
end $$;
revoke all on function private.turn_advance(public.combat_instances,public.combatants,jsonb) from public,anon,authenticated;

-- Run the normal version/visibility/ownership checks and reserve the ordered
-- mailbox first. Its private wake-up cannot be delivered before commit.
-- A stale or invalid direct order raises and rolls the entire reservation
-- back. Never turn a write failure into a second attempt through the GM.
create function private.dispatch_player_turn(fight_id uuid,operation text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 reply jsonb; mail private.adventure_turn_mail; f public.combat_instances; c public.combatants;
 cmd jsonb; verb text; previous jsonb; direct boolean; note text; fresh boolean:=false;
begin
 reply:=private.adventure_player_turn(fight_id,operation,args);
 if operation='watch' then
   -- Only the already authorized GM can read this opaque change marker.
   select * into mail from private.adventure_turn_mail where fight=fight_id;
   if mail.phase='done' and mail.reader is null then
     return reply||jsonb_build_object('committed',mail.ticket);
   end if;
   return reply;
 end if;
 if operation<>'send' or args->'server' is distinct from 'true'::jsonb then return reply;end if;
 select * into strict mail from private.adventure_turn_mail
   where fight=fight_id and ticket=(reply->>'ticket')::uuid and sender=auth.uid() and phase='queued' for update;
 cmd:=mail.command;verb:=cmd->>'kind';
 if (verb in ('move','end') or (verb='select' and cmd->>'key'='other')) is not true then return reply;end if;
 perform 1 from public.combatants where combat_id=fight_id order by id for update;
 select * into strict f from public.combat_instances where id=fight_id and status='active'
   and settings->>'origin'='adventure' and phase='movement' and active_actor_id=mail.actor for update;
 select * into strict c from public.combatants where id=mail.actor and combat_id=f.id and campaign_id=f.campaign_id;
 if c.source_type<>'character' or f.active_responder_id is not null or c.status<>'active'
    or c.current_kp is null or c.current_kp<=0 or c.state->>'in_reserve'='true' then return reply;end if;
 perform 1 from public.characters pc join public.campaign_members cm on cm.campaign_id=pc.campaign_id
   and cm.user_id=pc.owner_id and cm.role='player' where pc.id=c.source_id and pc.campaign_id=f.campaign_id
   and pc.owner_id=auth.uid() and pc.is_npc is not true for share of pc,cm;
 if not found then raise exception 'Owner';end if;
 perform 1 from public.game_sessions where id=f.session_id and campaign_id=f.campaign_id and status='active' for share;
 if not found then raise exception 'Session';end if;
 perform 1 from public.campaign_maps where id=f.map_id and campaign_id=f.campaign_id and player_visible for share;
 if not found then raise exception 'Map';end if;
 perform 1 from public.combat_actions where combat_id=f.id order by id for update;
 if mail.snapshot is distinct from private.turn_version(f.id) or private.adventure_live_access(f.id) is not true
    or not exists(select from private.turn_roster(f.id,auth.uid()) t where t.id=c.id and t.owned)
   then raise exception 'Version';end if;
 if exists(select from public.combatant_effects where combat_id=f.id and combatant_id=c.id and status='active')
    or exists(select from public.combat_area_effects where combat_id=f.id and status='active')
    or exists(select from public.combat_actions a where a.combat_id=f.id and a.status<>'cancelled' and
       (a.status<>'resolved' or (a.action_type='attack' and a.result->>'hit_resolved' is distinct from 'true')
         or (a.round_number=f.round_number and a.combatant_id=c.id and a.action_type='spell')))
    then return reply;end if;
 previous:=f.settings->'turn_undo_current';
 if (previous @> jsonb_build_object('turn_start',true,'actor_id',c.id,'combat_id',f.id,'round_number',f.round_number)) is not true then
   if c.movement_remaining is distinct from c.movement_max or exists(select from public.combat_actions
      where combat_id=f.id and combatant_id=c.id and round_number=f.round_number and status<>'cancelled') then return reply;end if;
   previous:=private.turn_checkpoint(f);fresh:=true;
 end if;
 if verb='move' then
   direct:=private.turn_walk(f,c,cmd);
 elsif verb='end' then
   direct:=private.turn_advance(f,c,previous);
 else
   if c.movement_max-c.movement_remaining>floor(c.movement_max/2.0) or exists(select from public.combat_actions
      where combat_id=f.id and combatant_id=c.id and round_number=f.round_number and status<>'cancelled')
      then return reply;end if;
   note:=cmd->>'note';
   if jsonb_typeof(cmd->'note') is distinct from 'string' or length(note)>160 or note ~ '[<>[:cntrl:]]' then raise exception 'Note';end if;
   note:=btrim(note);
   insert into public.combat_actions(combat_id,campaign_id,combatant_id,round_number,phase,action_type,slot_key,
     source_data,status,sequence,result,player_visible,created_by)
   values(f.id,f.campaign_id,c.id,f.round_number,'movement','other','primary',
     '{"action_key":"other","label":"Annan handling","mode":"other"}','resolved',
     greatest(0,(c.state->>'initiative_rank')::int-1),jsonb_build_object('description',note),true,auth.uid());
   insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
   values(f.id,f.campaign_id,f.round_number,'movement',c.id,'other',c.name_snapshot||' · '||coalesce(nullif(note,''),'Annan handling'),'{}',true);
   direct:=true;
 end if;
 if direct is not true then return reply;end if;
 if fresh and verb<>'end' then
   update public.combat_instances set settings=settings||jsonb_build_object('turn_undo_current',previous) where id=f.id;
 end if;
 update private.adventure_turn_mail set phase='done',command='{}' where fight=f.id and ticket=mail.ticket and phase='queued';
 if not found then raise exception 'Receipt';end if;
 return reply||jsonb_build_object('committed',true);
exception when others then
 if operation is distinct from 'send' or args->'server' is distinct from 'true'::jsonb then raise;end if;
 raise exception 'Handlingen kunde inte bekräftas. Kontrollera turen och stridsloggen.' using errcode='42501';
end $$;
revoke all on function private.dispatch_player_turn(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.dispatch_player_turn(uuid,text,jsonb) to authenticated;
create or replace function public.adventure_player_turn(fight_id uuid,operation text,args jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.dispatch_player_turn(fight_id,operation,args)
$$;
notify pgrst,'reload schema';
