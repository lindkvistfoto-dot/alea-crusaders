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
commit;
