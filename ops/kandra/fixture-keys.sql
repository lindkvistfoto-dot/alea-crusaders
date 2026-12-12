-- Operator data only. Narrow the existing snapshot to its registered primary keys.
-- Never recapture live rows when upgrading an existing campaign.
begin;
set local lock_timeout='3s';
select kandra.assert_dev(kandra.campaign());
select pg_advisory_xact_lock(hashtextextended(kandra.campaign()::text,0));
do $register$
declare b kandra.baseline; match_keys text;
begin
 if exists (select from kandra.installation where version=3) then return; end if;
 if (select count(*) from kandra.baseline)<>33 then raise exception 'Expected the installed Kandra reference'; end if;
 -- Some historical installations captured no hex rows. Define neutral settings
 -- from the documented fixture, independently of any current manual preferences.
 update kandra.baseline set snapshot=(
   select jsonb_agg(jsonb_build_object('campaign_id',kandra.campaign(),'session_id',kandra.id('session-active'),
     'map_id',kandra.id(map_key),'epoch',0,'round_no',0,'paused_round',0,'prefs','{}'::jsonb,
     'spent','{}'::jsonb,'trails','{}'::jsonb,'dispositions','{}'::jsonb) order by map_key)
   from unnest(array['map-gata','map-krypta','map-vardshus']) map_key
 ) where rel='public.adventure_hex_state'::regclass and snapshot='[]'::jsonb;
 for b in select * from kandra.baseline order by ordinal loop
   select string_agg(format('ref->%L=to_jsonb(t)->%L',key,key),' and ' order by key)
     into match_keys from unnest(b.keys) key;
   if match_keys is null then raise exception 'Missing keys on %', b.rel; end if;
   update kandra.baseline set scope=format(
     '(%s) and exists (select from kandra.baseline fixture, lateral jsonb_array_elements(fixture.snapshot) ref where fixture.rel=%L::regclass and %s)',
     b.scope, 'public.'||(select relname from pg_class where oid=b.rel), match_keys)
   where ordinal=b.ordinal;
 end loop;
 insert into kandra.installation(version) values(3);
end $register$;

-- A v3 snapshot may predate these columns. jsonb_populate_recordset
-- turns absent keys into NULL, even on a column with a non-null default.
-- Use only the original migration defaults for columns actually installed.
-- Captured values (including explicit nulls) always take precedence.
with additions(relname,defaults) as (values
 ('campaign_map_objects','{"earth_blocked":false,"opening":null,"door_swing":null,"secret_door":false,"passage_depth_m":null}'::jsonb),
 ('adventure_map_figures','{"footprint":null,"place_side":null,"place_participates":true,"place_art":"auto"}'::jsonb),
 ('honor_grants','{"award_tier":null,"ending_session_id":null,"ending_combat_id":null,"devastating_blow_combat_id":null}'::jsonb)
), installed as (
 select a.attrelid, jsonb_object_agg(d.key,d.value) defaults
 from additions x cross join lateral jsonb_each(x.defaults) d
 join pg_attribute a on a.attrelid=to_regclass('public.'||x.relname)
   and a.attnum>0 and not a.attisdropped and a.attname=d.key
 group by a.attrelid
), upgraded as (
 select b.ordinal,jsonb_agg(i.defaults||r.item order by r.n) snapshot
 from kandra.baseline b join installed i on b.rel=i.attrelid
 cross join lateral jsonb_array_elements(b.snapshot) with ordinality r(item,n)
 group by b.ordinal
)
update kandra.baseline b set snapshot=u.snapshot from upgraded u
where b.ordinal=u.ordinal and b.snapshot is distinct from u.snapshot;
commit;
