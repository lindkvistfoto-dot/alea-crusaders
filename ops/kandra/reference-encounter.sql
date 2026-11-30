-- Add an independently viewable combat on the crypt map. The party stays on Barrikadgatan.
begin;
select kandra.assert_dev(kandra.campaign());
select pg_advisory_xact_lock(hashtextextended(kandra.campaign()::text,0));
do $setup$
declare c uuid:=kandra.campaign(); m uuid:=kandra.id('map-krypta'); s uuid:=kandra.id('session-active');
 previous_map uuid; fight uuid; actors jsonb:='[]'; a record; who uuid; figure uuid; actor uuid; init jsonb;
begin
 if exists(select from kandra.installation where version=2) then return; end if;
 select active_map_id into strict previous_map from public.campaign_map_settings where campaign_id=c for update;
 if previous_map<>kandra.id('map-gata') or not exists(select from public.game_sessions where id=s and campaign_id=c and status='active')
   or exists(select from public.combat_instances where campaign_id=c and map_id=m and session_id=s) then raise exception 'Reference encounter requires an unused crypt in the initial session';end if;
 for a in select * from (values ('vakt','Portvakten i valvet',2,4,14,'heroes'),('skytt','Upprorsskytten',4,4,10,'enemies')) v(key,name,q,r,kp,side) loop
  who:=kandra.id('enemy-'||a.key); figure:=kandra.id('crypt-figure-'||a.key); actor:=kandra.id('crypt-actor-'||a.key);
  insert into public.adventure_map_figures(id,campaign_id,session_id,map_id,monster_id,name,q,r,player_visible)
   values(figure,c,s,m,who,a.name,a.q,a.r,true);
  actors:=actors||jsonb_build_array(jsonb_build_object('id',actor,'figure_id',figure,'source_id',who,'q',a.q,'r',a.r,
    'side',a.side,'sort_order',jsonb_array_length(actors),'current_kp',a.kp,'max_kp',a.kp,'current_psy',8,'max_psy',8,
    'movement_max',12,'flying',false,'state',jsonb_build_object('smi',14,'sty',13,'initiative_roll',5,'initiative_total',19)));
 end loop;
 init:=jsonb_build_object('order',jsonb_build_array(kandra.id('crypt-actor-vakt'),kandra.id('crypt-actor-skytt')));
 perform set_config('request.jwt.claim.sub',kandra.id('user-sl')::text,true);
 perform set_config('request.headers','{"x-client-info":"alea-adventure-combat"}',true);
 update public.campaign_map_settings set active_map_id=m where campaign_id=c;
 fight:=public.start_adventure_encounter(m,s,null,actors,init);
 update public.campaign_map_settings set active_map_id=previous_map where campaign_id=c;
 for a in select * from (values ('krigare','astrid'),('magiker','lyra'),('anka','evalin'),('tjuv','')) v(key,profile) loop
  update public.characters set data=data||jsonb_build_object('heroClassProfile',a.profile,'portrait',
    case when a.profile='' then './assets/arcane/system/v1/icon-person.avif' else './preview/party-panel/scene/'||a.profile||'.webp' end)
    where id=kandra.id('char-'||a.key) and campaign_id=c;
 end loop;
 -- Extend an already captured V1 baseline only with new fixture rows and the two explicit art fields.
 if to_regclass('kandra.baseline') is not null then
  update kandra.baseline b set snapshot=snapshot||(select jsonb_agg(to_jsonb(t)) from public.adventure_map_figures t
    where campaign_id=c and map_id=m and id in (kandra.id('crypt-figure-vakt'),kandra.id('crypt-figure-skytt')))
    where rel='public.adventure_map_figures'::regclass;
  update kandra.baseline set snapshot=snapshot||(select jsonb_agg(to_jsonb(t)) from public.combat_instances t where id=fight and campaign_id=c)
    where rel='public.combat_instances'::regclass;
  update kandra.baseline set snapshot=snapshot||(select jsonb_agg(to_jsonb(t)) from public.combatants t where combat_id=fight and campaign_id=c)
    where rel='public.combatants'::regclass;
  update kandra.baseline b set snapshot=(select jsonb_agg(jsonb_set(x,'{data}',(x->'data')||jsonb_build_object(
   'heroClassProfile',ch.data->'heroClassProfile','portrait',ch.data->'portrait'))) from jsonb_array_elements(b.snapshot) x
   join public.characters ch on ch.campaign_id=c and ch.id=(x->>'id')::uuid) where rel='public.characters'::regclass;
 end if;
 insert into kandra.installation(version) values(2);
end $setup$;
commit;
