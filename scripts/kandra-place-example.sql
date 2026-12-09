-- Manual, DEV only. The first run adds a foundation to an unused Kandra map.
-- Later runs preserve all edits. No session is created and no map is shared.
do $example$
declare
 c uuid := kandra.campaign();
 m public.campaign_maps;
 inn uuid; office uuid; guard_id uuid; archer_id uuid;
 figures jsonb := '[]'; doc jsonb; problems jsonb;
begin
 perform kandra.assert_dev(c);
 perform pg_advisory_xact_lock(hashtextextended(c::text,43));
 select * into strict m from public.campaign_maps where campaign_id=c and name='Den spruckna lyktan' for update;
 if exists(select from private.place_maps where map_id=m.id) then return;end if;
 if exists(select from public.campaign_combat_scenes where map_id=m.id)
   or exists(select from public.combat_instances where map_id=m.id)
   or exists(select from private.adventure_battle_preparations where map_id=m.id)
   or exists(select from public.adventure_map_figures where map_id=m.id)
   or exists(select from public.campaign_map_settings where campaign_id=c and active_map_id=m.id)
 then raise exception 'Exempelkartan används redan.';end if;
 select id into strict inn from public.campaign_locations where campaign_id=c and location_key='vard';
 select id into strict office from public.campaign_locations where campaign_id=c and location_key='vakt';
 select id into strict guard_id from public.campaign_monsters where campaign_id=c and name='Portvakten';
 select id into strict archer_id from public.campaign_monsters where campaign_id=c and name='Skymningsskytten';
 for i in 1..5 loop
  figures:=figures||jsonb_build_array(jsonb_build_object(
   'id',gen_random_uuid(),'kind','monster','source_id',case when i=5 then archer_id else guard_id end,
   'name',case when i=5 then 'Skymningsskytten' else 'Portvakt '||i end,
   'q',case when i=5 then 6 else i end,'r',6,'player_visible',i<5,
   'side','enemies','art','auto','participates',true,
   'footprint',case when i=5 then '{"shape":"triangle3","facing":1}'::jsonb
                    else '{"shape":"single","facing":0}'::jsonb end));
 end loop;
 doc:=jsonb_build_object('figures',figures,'terrain','[]'::jsonb,'links',jsonb_build_array(
  jsonb_build_object('location',inn,'cells','[[1,3],[2,3],[3,3],[4,3]]'::jsonb),
  jsonb_build_object('location',office,'cells','[[8,3],[9,3],[10,3],[11,3]]'::jsonb)));
 problems:=private.place_errors(m,doc);
 if problems<>'[]' then raise exception 'Kontrollera exempelkartan %',problems;end if;
 insert into private.place_maps(map_id,campaign_id,revision,draft,published,enabled) values(m.id,c,1,doc,doc,true);
 insert into private.place_history(map_id,revision,campaign_id,operation,snapshot)
 select b.map_id,b.revision,b.campaign_id,'kandra-example',to_jsonb(b) from private.place_maps b where b.map_id=m.id;
end $example$;
