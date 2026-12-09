-- A published ending survives the map and combat frame. Only the authenticated
-- reader may dismiss it. The acknowledgement never mutates a grant or battle.
alter table private.group_endings add column report jsonb not null default '{}';
create table private.ending_dismissals(
  ending bigint references private.group_endings(sequence) on delete cascade,
  reader uuid not null references auth.users(id) on delete cascade,
  dismissed_at timestamptz not null default now(), primary key(ending,reader)
);
alter table private.ending_dismissals enable row level security;
revoke all on private.ending_dismissals from public,anon,authenticated,service_role;

-- The legacy GM archive embeds private totals and notes in settings. Readers
-- of a finished report must use the filtered projection even outside adventure mode.
create policy finished_summary_private on public.combat_instances as restrictive for select to authenticated
 using (status<>'completed' or not (settings ? 'end_summary')
   or private.is_campaign_gm(campaign_id) or private.is_admin());

create function private.can_read_ending(e private.group_endings) returns boolean
language sql stable set search_path='' as $$
 select auth.uid() is not null and
   (private.is_campaign_gm(e.campaign_id) or (e.closing_admin=auth.uid() and private.is_admin())
    or (auth.uid()=any(e.audience) and private.is_campaign_member(e.campaign_id)))
   and (e.combat_id is null or not private.is_replaced_kandra_combat(e.combat_id))
$$;

-- Freeze the public roster before exploration replaces the board. Do not copy
-- private scene titles, monster vitals, raw messages, actions or GM notes.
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
    'enemyVictory',coalesce(bool_and(status in ('dead','defeated','unconscious') or current_kp<=0)
       filter(where side='heroes'),false) and count(*) filter(where side='enemies' and status='active' and current_kp>0)>0
  ) into snapshot from public.combatants where id=any(visible);
  insert into private.group_endings(campaign_id,session_id,combat_id,audience,rounds,facts,report,awards)
    values(old.campaign_id,old.session_id,old.id,private.ending_audience(old.campaign_id,old.session_id),
      greatest(1,old.round_number),facts,snapshot,private.ending_awards(old.campaign_id,old.session_id,old.id,recipients,facts))
    on conflict do nothing;
  return new;
end $$;

-- Use the same effective facts for counters, highlights and the paged public log.
-- Multi-target spell results replace their parent damage, so each loss counts once.
create function private.report_amount(n jsonb) returns numeric language sql immutable set search_path='' as $$
 select case when jsonb_typeof(n)='number' then greatest(0,n::text::numeric) else 0 end
$$;
create function private.report_events(e private.group_endings)
returns table(seq bigint,action_fact bigint,kind text,damage numeric,healing numeric,entry jsonb)
language sql stable set search_path='' as $$
 with facts as (
   select f.*,coalesce(f.payload->'target_result',f.payload->'result') as result
   from public.chronicle_effective_events f
   where f.campaign_id=e.campaign_id and f.combat_id=e.combat_id and f.session_id=e.session_id
    and (f.id=any(e.facts) or (f.source_event_id=any(e.facts) and f.event_type in ('combat.spell_target','combat.defeat')))
 ), amounts as (
   select f.*,case when event_type='combat.defeat' or (event_type='combat.spell_resolved'
      and exists(select from facts t where t.source_event_id=f.id and t.event_type='combat.spell_target'))
      then null else result->'damage' end as hit
   from facts f
 ), totals as (
   select a.*,case when jsonb_typeof(hit->'kp_before')='number' and jsonb_typeof(hit->'kp_after')='number'
      then greatest(0,private.report_amount(hit->'kp_before')-private.report_amount(hit->'kp_after'))
      else private.report_amount(hit->'net_damage') end as lost,
      case when event_type='combat.spell_resolved' then private.report_amount(result->'healing_restored') else 0 end as restored
   from amounts a
 )
 select id,coalesce(source_event_id,id),event_type,lost,restored,jsonb_build_object('round',round_number,'kind',event_type,
   'actor',actor_name,'target',target_name,'damage',lost,'healing',restored,
   'gross',private.report_amount(hit->'gross_damage'),
   'spell',case when event_type='combat.spell_resolved' then payload->>'spell_name' end)
 from totals order by id
$$;

-- Bane grants are mutable lifetime rows. Keep only the highest threshold actually
-- crossed in this battle, tied to the visible defeating fact and the original grant.
-- Later stars must never rewrite an earlier report. Corrections can remove a step.
create function private.battle_stars(e private.group_endings)
returns table(grant_id uuid,level integer) language sql stable set search_path='' as $$
 with candidates as (
   select g.id,g.character_id,r.race_key,r.bronze,r.silver,r.gold
   from public.chronicle_bane_bindings b join public.chronicle_bane_rules r using(rule_key)
   join public.honor_grants g on g.honor_id=b.honor_id and g.source_event_id='chronicle.bane:'||r.rule_key
   where b.campaign_id=e.campaign_id and g.revoked_at is null and exists(
     select from public.chronicle_effective_events f where f.combat_id=e.combat_id and f.source_event_id=any(e.facts)
       and f.event_type='combat.defeat' and f.actor_source_id=g.character_id and lower(btrim(f.target_race))=r.race_key)
 ), firsts as (
   select distinct on (c.id,f.combat_id,f.target_combatant_id) c.*,f.id as fact,f.combat_id,f.source_event_id
   from candidates c join public.chronicle_effective_events f on f.actor_source_id=c.character_id
    and f.actor_source_type='character' and f.campaign_id=e.campaign_id and f.event_type='combat.defeat'
    and lower(btrim(f.target_race))=c.race_key and f.target_combatant_id is not null and f.combat_id is not null
   order by c.id,f.combat_id,f.target_combatant_id,f.id
 ), ranked as (select *,row_number() over(partition by id order by fact) n from firsts)
 select id,max(case n when gold then 3 when silver then 2 when bronze then 1 end)
 from ranked where combat_id=e.combat_id and source_event_id=any(e.facts) and n in (bronze,silver,gold) group by id
$$;
create function private.freeze_battle_stars() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update private.group_endings set report=report||jsonb_build_object('starGrants',
   coalesce((select jsonb_object_agg(s.grant_id,jsonb_build_object('level',s.level,'recipient',ch.name,'title',d.name))
     from private.battle_stars(new) s join public.honor_grants g on g.id=s.grant_id
     join public.characters ch on ch.id=g.character_id join public.honor_definitions d on d.id=g.honor_id),'{}'))
 where sequence=new.sequence;
 return null;
end $$;
create trigger freeze_battle_stars after insert on private.group_endings for each row
 when(new.combat_id is not null) execute function private.freeze_battle_stars();

create function private.report_awards(e private.group_endings) returns jsonb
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
 select coalesce(jsonb_agg(jsonb_build_object('title',a.title,'recipient',a.recipient,'tier',a.tier,
    'definition',d.id,'category',d.category,'stars',a.stars,'merit',a.merit)
    order by (d.category='badge') desc,a.title,a.tier,a.recipient,a.id),'[]')
 from (select * from grants union all select * from stars) a
 join public.honor_definitions d on d.id=a.honor_id and d.status='active' and d.visibility='public'
   and (d.campaign_id is null or d.campaign_id=e.campaign_id)
 join public.characters ch on ch.id=a.character_id and ch.campaign_id=e.campaign_id
$$;

create function private.ending_json(e private.group_endings) returns jsonb language sql stable set search_path='' as $$
 with events as materialized (select * from private.report_events(e)),
 ranked as (select *,greatest(damage,healing,private.report_amount(entry->'gross')) as score from events),
 per_action as (select distinct on (action_fact) * from ranked
   order by action_fact,(kind='combat.defeat') desc,score desc,seq),
 selected as (select * from per_action order by (kind='combat.defeat') desc,score desc,seq desc limit 3)
 select jsonb_build_object('id',e.sequence::text,'session',e.session_id,'kind',case when e.combat_id is null then 'meeting' else 'battle' end,
   'closed',e.published_at,'reason',e.reason,'rounds',e.rounds,'message',e.message,
   'report',e.report-'starGrants',
   'highlights',coalesce((select jsonb_agg(entry order by seq) from selected),'[]'),
   'events',(select jsonb_build_object('attacks',count(*) filter(where kind='combat.attack_resolved'),
      'parries',count(*) filter(where kind='combat.parry_resolved'),'spells',count(*) filter(where kind='combat.spell_resolved'),
      'damage',coalesce(sum(damage),0),'healing',coalesce(sum(healing),0)) from events),
   'awards',private.report_awards(e))
$$;
create or replace function private.read_group_endings(p_campaign uuid,p_before bigint,p_limit integer,p_meetings uuid[]) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select private.ending_json(e) from private.group_endings e where e.campaign_id=p_campaign
   and (p_meetings is null or (e.combat_id is null and e.session_id=any(p_meetings)))
   and (p_before is null or e.sequence<p_before) and private.can_read_ending(e)
 order by e.sequence desc limit greatest(1,least(coalesce(p_limit,12),30))
$$;

-- One small request on reconnect or completion. Select the oldest still open
-- regardless of how many newer endings have accumulated. Never use a shared cursor.
create function private.report_action(p_campaign uuid,p_action text,p_id bigint,p_offset integer)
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
create function public.battle_report(p_campaign uuid,p_action text,p_id bigint default null,p_offset integer default 0)
returns jsonb language sql security invoker set search_path='' as $$
 select private.report_action(p_campaign,p_action,p_id,p_offset)
$$;
revoke all on function private.can_read_ending(private.group_endings),private.report_amount(jsonb),
 private.report_events(private.group_endings),private.battle_stars(private.group_endings),private.freeze_battle_stars(),
 private.report_awards(private.group_endings),private.ending_json(private.group_endings),
 private.report_action(uuid,text,bigint,integer),public.battle_report(uuid,text,bigint,integer)
 from public,anon,authenticated,service_role;
grant execute on function private.report_action(uuid,text,bigint,integer),public.battle_report(uuid,text,bigint,integer) to authenticated;
notify pgrst,'reload schema';
