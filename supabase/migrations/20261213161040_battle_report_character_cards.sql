-- Compact character cards for shared battle reports. No historical records are rewritten.
create or replace function private.capture_group_combat_ending() returns trigger
language plpgsql security definer set search_path='' as $$
declare visible uuid[]; recipients uuid[]; facts bigint[]; snapshot jsonb;
begin
  perform 1 from public.game_sessions where id=old.session_id and campaign_id=old.campaign_id
    and status in ('active','paused') for share;
  if not found then return new; end if;
  select array(select a.id from public.combatants a where a.combat_id=old.id and a.campaign_id=old.campaign_id
    and a.visible_to_players and a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
    and (old.settings->>'origin' is distinct from 'adventure'
      or private.adventure_motion_visible(old.id,a.id,'[]')
      -- Motion requires an active fight. Closing from pause must use the same
      -- map discovery check without authorizing any motion while paused.
      or (old.status='paused' and exists(
        select from public.campaign_maps m where m.id=old.map_id and m.campaign_id=old.campaign_id and m.player_visible
        and case when old.settings->>'position_scope'='battle' then m.fully_revealed
          else (a.source_instance_key like 'summon:%' and private.adventure_figure_discovered(m.id,m.campaign_id,a.q,a.r))
            or exists(select from public.adventure_map_figures f where f.id::text=a.source_instance_key
              and f.map_id=m.id and f.session_id=old.session_id and f.campaign_id=m.campaign_id and f.player_visible
              and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r))
        end)))) into visible;
  select array(select source_id from public.combatants where id=any(visible) and source_type='character') into recipients;
  select array(select e.id from public.chronicle_effective_events e join public.combat_actions a on a.id=e.source_action_id
    and a.combat_id=old.id and a.campaign_id=old.campaign_id and a.player_visible
    where e.session_id=old.session_id and e.campaign_id=old.campaign_id and e.combat_id=old.id
      and e.event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved')
      and e.actor_combatant_id=any(visible)
      and (e.target_combatant_id=any(visible) or (e.target_combatant_id is null and e.event_type='combat.spell_resolved'))
      and not exists(select from public.chronicle_effective_events t where t.source_event_id=e.id
        and t.event_type in ('combat.spell_target','combat.defeat') and (t.target_combatant_id=any(visible)) is not true)
    order by e.id) into facts;
  select jsonb_build_object(
    'title',(select m.name from public.campaign_maps m where m.id=old.map_id and m.campaign_id=old.campaign_id and m.player_visible),
    'participants',count(*),
    'defeated',count(*) filter(where side='enemies' and (status in ('dead','defeated','unconscious') or current_kp<=0)),
    'heroes',coalesce(jsonb_agg(jsonb_build_object('name',name_snapshot,'status',status,
      'kp',current_kp,'max',max_kp) order by name_snapshot,id) filter(where side='heroes'),'[]'),
    'characterCards',coalesce((select jsonb_agg(jsonb_build_object('id',ch.id,'name',p.name_snapshot,'status',p.status,
      'kp',p.current_kp,'max',p.max_kp,'hero',case
        when ch.data->>'heroClassProfile' in ('astrid','lyra','evalin') then ch.data->>'heroClassProfile'
        when ch.data->>'id' in ('astrid','lyra','evalin') then ch.data->>'id' end)
        order by p.name_snapshot,p.id)
      from public.combatants p join public.characters ch on p.source_type='character' and p.source_id=ch.id
        and ch.campaign_id=p.campaign_id and not ch.is_npc
      where p.id=any(visible) and p.side='heroes'),'[]'),
    'enemyVictory',coalesce(bool_and(status in ('dead','defeated','unconscious') or current_kp<=0)
       filter(where side='heroes'),false) and count(*) filter(where side='enemies' and status='active' and current_kp>0)>0
  ) into snapshot from public.combatants where id=any(visible);
  insert into private.group_endings(campaign_id,session_id,combat_id,audience,rounds,facts,report,awards)
    values(old.campaign_id,old.session_id,old.id,private.ending_audience(old.campaign_id,old.session_id),
      greatest(1,old.round_number),facts,snapshot,private.ending_awards(old.campaign_id,old.session_id,old.id,recipients,facts))
    on conflict do nothing;
  return new;
end $$;

-- Only ending-admitted facts contribute to public character cards. Never read
-- unrestricted Chronicle results or the SL log through this route.
create or replace function private.report_awards(e private.group_endings) returns jsonb
language sql stable set search_path='' as $$
 with grants as (
   select distinct on (g.id) g.id,g.character_id,g.honor_id,g.award_tier as tier,g.earned_gold_stars as stars,
      item->>'recipient' as recipient,item->>'title' as title,
      case when g.devastating_blow_combat_id is not null then
        jsonb_build_object('gross',f.payload#>'{result,damage,gross_damage}','round',f.round_number) end as merit
   from jsonb_array_elements(e.awards) item join public.honor_grants g on g.id=(item->>'id')::uuid and g.revoked_at is null
     and g.source_event_id is not distinct from (item->>'source') and g.award_tier is not distinct from (item->>'tier')
     and g.character_id=(item->>'character')::uuid and g.honor_id=(item->>'definition')::uuid
   left join public.chronicle_effective_events f on g.source_event_id='chronicle.event:'||f.id
     and f.campaign_id=e.campaign_id and f.session_id=e.session_id
   where g.source_event_id is null or g.source_event_id not like 'chronicle.event:%' or f.id is not null
 ), stars as (
   select distinct on (g.id) g.id,g.character_id,g.honor_id,
     (array['bronze','silver','gold'])[s.level],s.level,original.item->>'recipient',original.item->>'title',null::jsonb
   from private.group_endings b cross join lateral private.battle_stars(b) s
   join public.honor_grants g on g.id=s.grant_id
   cross join lateral (select b.report->'starGrants'->(g.id::text) as item) original
   where b.campaign_id=e.campaign_id and b.session_id=e.session_id and b.combat_id is not null
     and (e.combat_id is null or b.combat_id=e.combat_id) and s.level<=(original.item->>'level')::integer
     and not private.is_replaced_kandra_combat(b.combat_id)
   order by g.id,s.level desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('character',a.character_id,'title',a.title,'recipient',a.recipient,'tier',a.tier,
    'definition',d.id,'category',d.category,'stars',a.stars,'merit',a.merit)
    order by (d.category='badge') desc,a.title,a.tier,a.recipient,a.id),'[]')
 from (select * from grants union all select * from stars) a
 join public.honor_definitions d on d.id=a.honor_id and d.status='active' and d.visibility='public'
   and (d.campaign_id is null or d.campaign_id=e.campaign_id)
 join public.characters ch on ch.id=a.character_id and ch.campaign_id=e.campaign_id
$$;

create function private.report_character_cards(anchor private.group_endings, scope_index integer)
returns jsonb language sql stable set search_path='' as $$
 with captured as materialized (
   select item, (item->>'id')::uuid as id, ord
   from jsonb_array_elements(coalesce(anchor.report->'characterCards','[]')) with ordinality h(item,ord)
 ), legacy_names as (
   select h.item,h.ord,count(*) over(partition by h.item->>'name') as copies
   from jsonb_array_elements(coalesce(anchor.report->'heroes','[]')) with ordinality h(item,ord)
   where not (anchor.report?'characterCards')
 ), legacy_facts as materialized (
   select f.actor_source_id,f.actor_source_type,f.actor_name,f.target_source_id,f.target_source_type,f.target_name
   from private.report_events(anchor) r join public.chronicle_effective_events f on f.id=r.seq
     and f.campaign_id=anchor.campaign_id and f.combat_id=anchor.combat_id
   where exists(select from legacy_names)
 ), legacy_ids as (
   select h.ord, (array_agg(distinct ch.id))[1] as id from legacy_names h
   join lateral (
     select f.actor_source_id as id from legacy_facts f where f.actor_source_type='character' and f.actor_name=h.item->>'name'
     union
     select f.target_source_id from legacy_facts f where f.target_source_type='character' and f.target_name=h.item->>'name'
   ) ids on h.copies=1
   join public.characters ch on ch.id=ids.id and ch.campaign_id=anchor.campaign_id and not ch.is_npc
   group by h.ord having count(distinct ch.id)=1
 ), heroes as materialized (
   select * from captured
   union all select h.item,i.id,h.ord from legacy_names h left join legacy_ids i using(ord)
 ), endings as materialized (
   select e.* from private.group_endings e
   where e.campaign_id=anchor.campaign_id and e.combat_id is not null
     and case scope_index when 0 then e.sequence=anchor.sequence
       when 1 then e.session_id=anchor.session_id when 2 then true else false end
     and private.can_read_ending(e)
     and (e.sequence=anchor.sequence or exists (
       select from heroes h join public.combatants a on a.source_id=h.id
       where a.source_type='character' and a.campaign_id=e.campaign_id and a.combat_id=e.combat_id))
 ), facts as materialized (
   select e.sequence as battle, t.*, f.actor_source_id as actor, f.target_source_id as target,
     f.actor_source_type, f.target_source_type, f.target_combatant_id, f.payload
   from endings e cross join lateral private.report_events(e) t
   join public.chronicle_effective_events f on f.id=t.seq and f.campaign_id=e.campaign_id and f.combat_id=e.combat_id
   where (f.actor_source_type='character' and f.actor_source_id in (select id from heroes))
      or (f.target_source_type='character' and f.target_source_id in (select id from heroes))
 ), per_battle as (
   select h.id, f.battle,
     sum(f.damage) filter(where f.actor_source_type='character' and f.actor=h.id) as given,
     count(distinct f.target_combatant_id) filter(where f.kind='combat.defeat' and f.actor_source_type='character' and f.actor=h.id) as defeats
   from heroes h join facts f on (f.actor_source_type='character' and f.actor=h.id) or (f.target_source_type='character' and f.target=h.id)
   group by h.id,f.battle
 ), meeting_awards as materialized (
   select item,e.sequence from private.group_endings e
   cross join lateral jsonb_array_elements(private.report_awards(e)) a(item)
   where scope_index=1 and e.campaign_id=anchor.campaign_id and e.session_id=anchor.session_id
     and private.can_read_ending(e) and (e.combat_id is null or not exists (
       select from private.group_endings m where m.session_id=e.session_id and m.campaign_id=e.campaign_id
         and m.combat_id is null and private.can_read_ending(m)))
 ), practice as (
   select f.actor, f.kind,
     case f.kind when 'combat.attack_resolved' then f.payload->>'weapon_key' else f.payload->>'spell_key' end as key,
     case f.kind when 'combat.attack_resolved' then f.payload#>>'{result,weapon_name}' else f.payload->>'spell_name' end as label,
     f.seq
   from facts f where f.actor_source_type='character' and f.kind in ('combat.attack_resolved','combat.spell_resolved')
 ), ranked as (
   select actor,kind,key,(array_agg(label order by seq desc) filter(where nullif(label,'') is not null))[1] as label,count(*) as uses
   from practice where nullif(key,'') is not null and key not in ('unarmed','natural')
   group by actor,kind,key
 ), lists as (
   select actor,kind,jsonb_agg(jsonb_build_object('name',label,'uses',uses) order by uses desc,label,key) as items
   from (select *,row_number() over(partition by actor,kind order by uses desc,label,key) as n from ranked where label is not null) a
   where n<=3 group by actor,kind
 )
 select coalesce(jsonb_agg((h.item-'id')||jsonb_build_object('stats',(
   select jsonb_build_object(
     'evidence',count(*),
     'attacks',count(*) filter(where kind='combat.attack_resolved' and actor_source_type='character' and actor=h.id),
     'hits',count(*) filter(where kind='combat.attack_resolved' and actor_source_type='character' and actor=h.id and jsonb_typeof(payload#>'{result,damage}')='object'),
     'parries',count(*) filter(where kind='combat.parry_resolved' and actor_source_type='character' and actor=h.id),
     'spells',count(*) filter(where kind='combat.spell_resolved' and actor_source_type='character' and actor=h.id),
     'damageGiven',coalesce(sum(damage) filter(where actor_source_type='character' and actor=h.id),0),
     'damageTaken',coalesce(sum(damage) filter(where target_source_type='character' and target=h.id),0),
     'defeats',coalesce((select sum(defeats) from per_battle where id=h.id),0),
     'maxHit',max(damage) filter(where actor_source_type='character' and actor=h.id and kind in ('combat.attack_resolved','combat.spell_resolved','combat.spell_target') and damage>0),
     'maxBattleDamage',(select max(given) from per_battle where id=h.id and given>0),
     'maxBattleDefeats',(select max(defeats) from per_battle where id=h.id and defeats>0),
     'awards',coalesce((select jsonb_agg(a.item-'character' order by a.sequence,a.item->>'title')
       from meeting_awards a where a.item->>'character'=h.id::text),'[]'),
     'weapons',coalesce((select items from lists where actor=h.id and kind='combat.attack_resolved'),'[]'),
     'spellsUsed',coalesce((select items from lists where actor=h.id and kind='combat.spell_resolved'),'[]')
   ) from facts where (actor_source_type='character' and actor=h.id) or (target_source_type='character' and target=h.id)
 )) order by h.ord),'[]') from heroes h
$$;
revoke all on function private.report_character_cards(private.group_endings,integer) from public,anon,authenticated,service_role;

create or replace function private.ending_json(e private.group_endings) returns jsonb language sql stable set search_path='' as $$
 with events as materialized (select * from private.report_events(e)),
 ranked as (
   select t.*,greatest(t.damage,t.healing,private.report_amount(t.entry->'gross')) as score,
     case when t.kind='combat.defeat' then 4 when t.healing>0 then 3
       when t.kind='combat.parry_resolved' and f.payload#>>'{result,outcome}' in ('success','perfect','special') then 3
       when t.damage>0 or t.kind='combat.spell_resolved' then 2 else 1 end as priority,
     case when t.kind='combat.defeat' then 'defeat' when t.healing>0 then 'healing'
       when t.kind in ('combat.spell_resolved','combat.spell_target') then 'spell'
       when t.kind='combat.parry_resolved' then 'parry' else 'attack' end as category
   from events t join public.chronicle_effective_events f on f.id=t.seq
 ),
 per_action as (select distinct on (action_fact) * from ranked
   order by action_fact,priority desc,score desc,seq),
 varied as (select *,row_number() over(partition by category order by priority desc,score desc,seq desc) as category_rank
   from per_action),
 selected as (select * from varied order by (priority>1) desc,category_rank,priority desc,score desc,seq desc limit 3)
 select jsonb_build_object('id',e.sequence::text,'session',e.session_id,'kind',case when e.combat_id is null then 'meeting' else 'battle' end,
   'closed',e.published_at,'reason',e.reason,'rounds',e.rounds,'message',e.message,
   'report',e.report-'starGrants'-'characterCards',
   'highlights',coalesce((select jsonb_agg(entry order by seq) from selected),'[]'),
   'events',(select jsonb_build_object('attacks',count(*) filter(where kind='combat.attack_resolved'),
      'parries',count(*) filter(where kind='combat.parry_resolved'),'spells',count(*) filter(where kind='combat.spell_resolved'),
      'damage',coalesce(sum(damage),0),'healing',coalesce(sum(healing),0)) from events),
   'awards',(select coalesce(jsonb_agg(item-'character' order by ord),'[]')
     from jsonb_array_elements(private.report_awards(e)) with ordinality a(item,ord)))
$$;
create or replace function private.report_action(p_campaign uuid,p_action text,p_id bigint,p_offset integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e private.group_endings; result jsonb;
begin
 if p_action='next' then
   select * into e from private.group_endings x where x.campaign_id=p_campaign
     and not exists(select from private.ending_dismissals d where d.reader=auth.uid() and d.ending=x.sequence)
     and private.can_read_ending(x) order by x.sequence limit 1;
   if not found then return null; end if;
   return private.ending_json(e);
 end if;
 select * into e from private.group_endings x where x.campaign_id=p_campaign and x.sequence=p_id and private.can_read_ending(x);
 if not found then return null; end if;
 if p_action='dismiss' then
   insert into private.ending_dismissals(ending,reader) values(e.sequence,auth.uid()) on conflict do nothing;
   return 'true';
 elsif p_action='read' then return private.ending_json(e);
 elsif p_action='access' then return 'true';
 elsif p_action='character_cards' and e.combat_id is not null and p_offset between 0 and 2 then
   return private.report_character_cards(e,p_offset);
 elsif p_action='log' and e.combat_id is not null then
   select coalesce(jsonb_agg(t.entry order by t.seq),'[]') into result from
     (select * from private.report_events(e) order by seq limit 51 offset greatest(0,p_offset)) t;
   return result;
 elsif p_action='details' and (private.is_campaign_gm(p_campaign) or private.is_admin()) then
   select jsonb_build_object('summary',i.settings->'end_summary','name',i.name,
     'log',(select coalesce(jsonb_agg(t.item order by t.id),'[]') from
       (select l.id,jsonb_build_object('round',l.round_number,'message',l.message) item
       from public.combat_log l where l.combat_id=i.id and l.campaign_id=p_campaign
       order by l.id limit 51 offset greatest(0,p_offset)) t))
   into result from public.combat_instances i where i.id=e.combat_id and i.campaign_id=p_campaign;
   return result;
 end if;
 return null;
end $$;
