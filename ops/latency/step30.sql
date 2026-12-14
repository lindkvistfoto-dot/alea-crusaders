-- Kandra DEV only. Use psql -1 -v ON_ERROR_STOP=1 -c "set local kandra.step30_mode='install'" -f ops/latency/step30.sql
-- Repeat with 'restore' even after a failed measurement. No new grants or tables.
set local lock_timeout='800ms';
set local statement_timeout='10s';
set local search_path=pg_catalog;
select kandra.assert_dev(kandra.campaign());
do $probe$
declare
 mode text:=current_setting('kandra.step30_mode',true);
 actor uuid:=kandra.id('latency-1');
 campaign uuid:=kandra.id('latency-campaign');
 fight uuid:=kandra.id('latency-fight-v54');
 f record; p record; patch record; src text; original text; candidate text;
 marker text:='/\*K30\*/.*?/\*END30\*/';
begin
 if mode is null or mode not in ('install','restore') then raise exception 'Missing step 30 mode';end if;
 if not pg_try_advisory_xact_lock(hashtextextended('kandra.step30',0)) then raise exception 'Another step 30 operation is active';end if;
 if mode='install' and not exists(
   select from public.combat_instances i join public.campaigns c on c.id=i.campaign_id
   join public.combatants a on a.combat_id=i.id and a.campaign_id=c.id
   where i.id=fight and c.id=campaign and c.created_by=kandra.id('user-sl')
    and c.name='Kandra · tillfälligt synkprov' and a.id=actor and a.id=i.active_actor_id
    and i.status='active' and i.phase='movement' and i.settings->>'position_scope'='battle'
    and i.session_id=kandra.id('latency-session') and i.map_id=kandra.id('latency-map-v1')
    and (a.q,a.r)=(4,4) and a.movement_remaining=500
 ) then raise exception 'Step 30 needs a fresh test fixture';end if;
 for f in select * from (values
   ('public.haj_move_combatant(uuid,integer,integer,numeric,jsonb)'::regprocedure,'a1fd747737c84255e5bb603157456f75',1),
   ('public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)'::regprocedure,'0d52b2482e08300c9af83b8bef84dc1e',2)
 ) x(fn,fingerprint,layer) loop
   select prosrc,pg_get_functiondef(oid) as ddl,proacl,proowner,proconfig,prosecdef into strict p from pg_proc where oid=f.fn;
   original=regexp_replace(p.prosrc,marker,'','g');
   if md5(original)<>f.fingerprint or not p.prosecdef or p.proconfig is distinct from array['search_path=""']
      or p.proowner<>current_user::regrole then raise exception 'Unexpected DEV function version or security settings';end if;
   candidate=original;
   -- Each addition is removable byte for byte. Only the two disposable actors can return timings.
   for patch in select * from (values
    (1,' v_actor record;', $s$
 k30 boolean:=p_combatant_id in (@actor@::uuid,@second@::uuid);
 k30_t timestamptz; k30_hex interval:=interval '0'; k30_write interval:=interval '0';
$s$),
    (1,'  v_cost:=private.icarus_step', $s$  if k30 then k30_t=clock_timestamp();end if;
$s$),
    (1,'  IF v_flight THEN v_cost:=1;', $s$  if k30 then k30_hex=k30_hex+(clock_timestamp()-k30_t);end if;
$s$),
    (1,'  UPDATE public.combatants SET q=', $s$  if k30 then k30_t=clock_timestamp();end if;
$s$),
    (1,'  -- Crossing an area', $s$  if k30 then k30_write=k30_write+(clock_timestamp()-k30_t);end if;
$s$),
    (1,' RETURN jsonb_build_object(''id'',p_combatant_id', $s$
 if k30 then
   perform set_config('kandra.step30_inner',jsonb_build_array(
     extract(epoch from k30_hex)*1000,extract(epoch from k30_write)*1000)::text,true);
 end if;
$s$),
    (2,' c public.combatants;', $s$
 k30 boolean:=p_combatant_id in (@actor@::uuid,@second@::uuid);
 k30_start timestamptz; k30_board timestamptz; k30_core timestamptz; k30_sync timestamptz;
 k30_visible timestamptz; k30_send timestamptz; k30_stop timestamptz; k30_parts jsonb;
$s$),
    (2,'  select * into strict c from public.combatants', $s$  if k30 then k30_start=clock_timestamp();end if;
$s$),
    (2,'  select * into strict m from public.campaign_maps', $s$  if k30 then k30_board=clock_timestamp();end if;
$s$),
    (2,'  result=public.alea_move_multhex', $s$  if k30 then
    perform set_config('kandra.step30_inner','',true);
    k30_core=clock_timestamp();
  end if;
$s$),
    (2,'  perform set_config(''alea.adventure_path_actor'','''',true);', $s$  if k30 then k30_sync=clock_timestamp();end if;
$s$),
    (2,'  select jsonb_agg(jsonb_build_array((h->>0)', $s$  if k30 then k30_visible=clock_timestamp();end if;
$s$),
    (2,'    perform private.adventure_emit', $s$    if k30 then k30_send=clock_timestamp();end if;
$s$),
    (2,'  return result;', $s$  if k30 and k30_send is not null then
    k30_stop=clock_timestamp();
    k30_parts=nullif(current_setting('kandra.step30_inner',true),'')::jsonb;
    result=result||jsonb_build_object('_k30',jsonb_build_array(
      extract(epoch from k30_start-transaction_timestamp())*1000,
      extract(epoch from k30_board-k30_start)*1000,
      extract(epoch from k30_core-k30_board)*1000,
      extract(epoch from k30_sync-k30_core)*1000,
      k30_parts->0,k30_parts->1,
      extract(epoch from k30_visible-k30_sync)*1000,
      extract(epoch from k30_send-k30_visible)*1000,
      extract(epoch from k30_stop-k30_send)*1000,
      extract(epoch from k30_stop-transaction_timestamp())*1000));
  end if;
$s$)
   ) edits(layer,anchor,extra) where layer=f.layer loop
     if cardinality(string_to_array(candidate,patch.anchor))<>2 then raise exception 'Step 30 marker mismatch';end if;
     candidate=replace(candidate,patch.anchor,'/*K30*/'||replace(replace(patch.extra,'@actor@',quote_literal(actor)),'@second@',quote_literal(kandra.id('latency-2')))||'/*END30*/'||patch.anchor);
   end loop;
   if regexp_replace(candidate,marker,'','g')<>original then raise exception 'Invalid reversible probe';end if;
   if mode='install' and p.prosrc<>original then raise exception 'Probe already installed';end if;
   if mode='restore' and p.prosrc not in (original,candidate) then raise exception 'Refusing to overwrite an unrelated edit';end if;
   src=case when mode='install' then candidate else original end;
   if src<>p.prosrc then execute replace(p.ddl,p.prosrc,src);end if;
   if not exists(select from pg_proc where oid=f.fn and prosrc=src and proowner=p.proowner
     and proacl is not distinct from p.proacl and proconfig=p.proconfig and prosecdef=p.prosecdef)
     then raise exception 'Function verification failed';end if;
 end loop;
end $probe$;
