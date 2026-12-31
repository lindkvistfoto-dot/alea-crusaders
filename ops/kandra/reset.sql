begin;
select kandra.assert_dev(kandra.campaign());
select pg_advisory_xact_lock(hashtextextended(kandra.campaign()::text,0));
-- Parent-first order for repair. Indirect ownership uses explicit trusted joins.
create table if not exists kandra.baseline (
 ordinal int primary key, rel regclass unique not null, area text not null, scope text not null,
 snapshot jsonb not null, keys text[] not null
);
create or replace function kandra.rows_for(rel regclass,scope text) returns jsonb
language plpgsql stable set search_path='' as $$
declare rows jsonb;
begin
 execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)),''[]'') from %s t where %s',rel,scope)
 into rows using kandra.campaign();
 return rows;
end $$;
do $capture$
declare a record; tbl regclass; cols text[]; n integer:=0;
begin
 if exists(select from kandra.baseline) then return; end if;
 if not exists(select from kandra.installation where version=1) then raise exception 'Seed missing';end if;
 for a in select * from (values
 ('characters','characters',null),('character_rest_state','characters',null),('character_erf_awards','characters',null),
 ('campaign_maps','maps',null),('campaign_map_settings','maps',null),('campaign_map_academy','maps',null),
 ('campaign_map_areas','maps',null),('campaign_location_state','maps',null),('campaign_map_character_positions','maps',null),
 ('campaign_map_objects','objects',null),('game_sessions','sessions',null),('game_session_participants','sessions',null),
 ('adventure_map_figures','figures',null),('adventure_hex_state','figures',null),('combat_instances','combat',null),
 ('combatants','combat',null),('combatant_effects','combat',null),('combat_hexes','combat',null),
 ('combat_battlefield_objects','combat',null),('combat_area_effects','combat',null),('combat_actions','combat',null),
 ('combat_area_events','combat',null),('combat_log','combat',null),
 ('combat_ammunition_spends','combat','exists(select from public.combat_instances b where b.id=t.combat_id and b.campaign_id=$1)'),
 ('campaign_images','gallery',null),('campaign_image_links','gallery',null),('campaign_location_assets','gallery',null),
 ('honor_definitions','honors',null),('honor_relief_variants','honors','exists(select from public.honor_definitions h where h.id=t.honor_id and h.campaign_id=$1)'),
 ('honor_grants','honors','exists(select from public.honor_definitions h join public.characters c on c.id=t.character_id where h.id=t.honor_id and h.campaign_id=$1 and c.campaign_id=$1)'),
 ('messenger_threads','messages',null),('messenger_messages','messages','exists(select from public.messenger_threads h where h.id=t.thread_id and h.campaign_id=$1)'),
 ('messenger_receipts','messages','exists(select from public.messenger_messages m join public.messenger_threads h on h.id=m.thread_id where m.seq=t.msg and h.campaign_id=$1)')
 ) v(name,area,scope) loop
  tbl:=('public.'||a.name)::regclass;
  select array_agg(att.attname order by ord) into strict cols from pg_index i
    cross join lateral unnest(i.indkey) with ordinality k(num,ord)
    join pg_attribute att on att.attrelid=i.indrelid and att.attnum=k.num where i.indrelid=tbl and i.indisprimary;
  n:=n+1;
  insert into kandra.baseline values(n,tbl,a.area,coalesce(a.scope,'t.campaign_id=$1'),
     kandra.rows_for(tbl,coalesce(a.scope,'t.campaign_id=$1')),cols);
 end loop;
end $capture$;
create or replace function kandra.semantic(rows jsonb) returns jsonb language sql immutable as $$
 -- Compare game values. Revisions must advance even when restoring the same KP.
 -- Older snapshots predate the nullable award_tier field. Preserve every actual tier.
 select coalesce(jsonb_agg(val order by val),'[]') from
 (select ((case when value->'award_tier'='null'::jsonb then value-'award_tier' else value end)
          -array['updated_at','revision']) #- '{data,live,vitalRevision}' val
  from jsonb_array_elements(rows)) s
$$;
-- Match the historical absence of award_tier to the migration's explicit NULL.
-- Do not ignore a stored tier, normalize other fields, or rewrite the baseline.
create or replace function kandra.baseline_semantic(target regclass, rows jsonb) returns jsonb
language sql stable set search_path='' as $$
 select kandra.semantic(case
  when target=pg_catalog.to_regclass('public.honor_grants')
   and exists(select from pg_catalog.pg_attribute
              where attrelid=target and attname='award_tier' and attnum>0 and not attisdropped and not attnotnull)
  then coalesce((select jsonb_agg(case when item ? 'award_tier' then item
                                     else item || '{"award_tier":null}'::jsonb end)
                 from jsonb_array_elements(rows) x(item)), '[]'::jsonb)
  else rows end)
$$;
create or replace function kandra.fingerprint(c uuid,part text default 'all') returns text
language plpgsql stable as $$
declare result text;
begin
 perform kandra.assert_dev(c);
 select md5(string_agg(rel::oid::text||kandra.semantic(kandra.rows_for(rel,scope))::text,'|' order by ordinal)) into result
 from kandra.baseline where part='all' or area=part;
 if result is null then raise exception 'Unknown reset area';end if;
 return result;
end $$;
-- Check every incoming FK before pruning an extra row. A future dependency fails closed.
create or replace function kandra.trim_extras(c uuid,part text) returns void language plpgsql set search_path='' as $$
declare a kandra.baseline; item jsonb; child record; used boolean; predicate text;
begin
 perform kandra.assert_dev(c);
 -- Refuse unhandled dependencies instead of cascading across a campaign or beyond the chosen area.
 for a in select * from kandra.baseline where part='all' or area=part order by ordinal desc loop
  select string_agg(format('base->%L = to_jsonb(t)->%L',k,k),' and ') into predicate from unnest(a.keys) k;
  if a.rel='public.adventure_map_figures'::regclass then
   predicate:=predicate||' and (base-''updated_at'')=(to_jsonb(t)-''updated_at'')';
  end if;
  for item in execute format('select to_jsonb(t) from %s t where (%s) and not exists
    (select from jsonb_array_elements($2) base where %s) for update',a.rel,a.scope,predicate) using c,a.snapshot loop
   for child in select fk.conrelid::regclass rel,string_agg(format('child.%I = parent.%I',ca.attname,pa.attname),' and ') cond
    from pg_constraint fk cross join lateral unnest(fk.conkey,fk.confkey) k(childnum,parentnum)
    join pg_attribute ca on ca.attrelid=fk.conrelid and ca.attnum=k.childnum
    join pg_attribute pa on pa.attrelid=fk.confrelid and pa.attnum=k.parentnum
    where fk.contype='f' and fk.confrelid=a.rel group by fk.oid,fk.conrelid loop
    execute format('select exists(select from %s child, jsonb_populate_record(null::%s,$1) parent where %s)',child.rel,a.rel,child.cond)
     into used using item;
    if used then raise exception 'Dependent row in %; reset stopped before cascade',child.rel;end if;
   end loop;
   select string_agg(format('to_jsonb(t)->%L=$2->%L',k,k),' and ') into predicate from unnest(a.keys) k;
   execute format('delete from %s t where (%s) and %s',a.rel,a.scope,predicate) using c,item;
  end loop;
 end loop;
end $$;
-- No RPC or grants. Data changes require serializable isolation and a fresh operator decision.
create or replace function kandra.reset(c uuid,part text,observed text,confirmation text)
returns void language plpgsql set search_path='' as $$
declare a kandra.baseline; item jsonb; child record; used boolean; predicate text; assignments text; field_list text; mismatches text;
begin
 perform kandra.assert_dev(c);
 if current_setting('transaction_isolation')<>'serializable' or confirmation is distinct from 'ÅTERSTÄLL KANDRA' then
   raise exception 'A deliberate serializable Kandra reset is required';end if;
 perform pg_advisory_xact_lock(hashtextextended(c::text,0));
 if not exists(select from kandra.installation where version=3) then raise exception 'Register fixture keys first'; end if;
 if current_setting('kandra_test.rehearsal',true) is distinct from 'rollback'
    and exists(select from public.game_sessions where campaign_id=c and status='active') then
   raise exception 'An active Kandra session is protected';
 end if;
 if observed is distinct from kandra.fingerprint(c,part) then raise exception 'Kandra changed: review again'; end if;
 perform kandra.trim_extras(c,part);
 for a in select * from kandra.baseline where part='all' or area=part order by case when rel='public.adventure_hex_state'::regclass then 12.5 else ordinal end loop
  -- Reconcile natural notification side effects before restoring sender/recipient history.
  if a.rel='public.messenger_threads'::regclass and part='all' then perform kandra.trim_extras(c,'messages');end if;
  if kandra.semantic(kandra.rows_for(a.rel,a.scope))=kandra.baseline_semantic(a.rel,a.snapshot) then continue;end if;
  if a.rel='public.combat_instances'::regclass then
   select coalesce(jsonb_agg(x||'{"active_actor_id":null,"active_responder_id":null}'),'[]') into a.snapshot from jsonb_array_elements(a.snapshot) x;
  end if;
  select string_agg(format('t.%I=b.%I',k,k),' and ') into predicate from unnest(a.keys) k;
  select string_agg(format('%I=b.%I',attname,attname),',') into assignments from pg_attribute
   where attrelid=a.rel and attnum>0 and not attisdropped and attgenerated='' and attidentity=''
    and not(attname=any(a.keys)) and attname not in ('campaign_id','updated_at','revision');
  if a.rel='public.campaign_map_academy'::regclass then assignments:=assignments||',revision=t.revision+1';end if;
  select string_agg(quote_ident(attname),',' order by attnum) into field_list from pg_attribute
   where attrelid=a.rel and attnum>0 and not attisdropped and attgenerated='';
  if assignments is not null then
   execute format('update %s t set %s from jsonb_populate_recordset(null::%s,$2) b where (%s) and %s
     and (to_jsonb(t)-''updated_at''-''revision'') is distinct from (to_jsonb(b)-''updated_at''-''revision'')',
     a.rel,assignments,a.rel,a.scope,predicate) using c,a.snapshot;
  end if;
  execute format('insert into %s(%s) overriding system value select %s from jsonb_populate_recordset(null::%s,$2) b
    where not exists(select from %s t where (%s) and %s)',a.rel,field_list,field_list,a.rel,a.rel,a.scope,predicate)
    using c,a.snapshot;
  if a.rel='public.messenger_messages'::regclass then
   -- Inserts stamp the current meeting; restore the immutable historical section after insertion.
   update public.messenger_messages m set period=b.period,period_session=b.period_session
   from jsonb_populate_recordset(null::public.messenger_messages,a.snapshot) b,public.messenger_threads t
   where m.seq=b.seq and m.thread_id=t.id and t.campaign_id=c and (m.period,m.period_session) is distinct from (b.period,b.period_session);
  end if;
 end loop;
 if part in ('all','combat') then
  update public.combat_instances f set active_actor_id=b.active_actor_id,active_responder_id=b.active_responder_id
  from kandra.baseline base cross join lateral jsonb_populate_recordset(null::public.combat_instances,base.snapshot) b
  where base.rel='public.combat_instances'::regclass and f.campaign_id=c and f.id=b.id and
   (f.active_actor_id,f.active_responder_id) is distinct from (b.active_actor_id,b.active_responder_id);
 end if;
 select string_agg(rel::text, ', ' order by ordinal) into mismatches
 from kandra.baseline where (part='all' or area=part) and
   kandra.semantic(kandra.rows_for(rel,scope))<>kandra.baseline_semantic(rel,snapshot);
 if mismatches is not null then
   raise exception 'Baseline mismatch: entire reset rolled back' using detail=mismatches;
 end if;
end $$;
revoke all on all functions in schema kandra from public,anon,authenticated;
revoke all on all tables in schema kandra from public,anon,authenticated;
commit;
