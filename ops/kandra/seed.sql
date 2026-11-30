-- First installation only. Re-entry never modifies a game in progress.
begin;
select kandra.assert_dev(kandra.campaign());
select pg_advisory_xact_lock(hashtextextended(kandra.campaign()::text,0));
create table if not exists kandra.installation(version integer primary key, installed_at timestamptz not null default now());
do $seed$
declare c uuid:=kandra.campaign(); z uuid; gm uuid:=kandra.id('user-sl'); site uuid:=kandra.id('site');
 meeting uuid:=kandra.id('session-active'); hist uuid:=kandra.id('session-history');
 a record; m uuid; loc uuid; u uuid; ch uuid; w record; eq jsonb; arr jsonb; d jsonb;
 msg bigint; stamp timestamptz:='2026-11-15 18:00+00'; n integer:=0;
begin
 if exists(select from kandra.installation where version=1) then return; end if;
 select created_by into strict z from public.campaigns where id=c;
 insert into public.campaign_sites(id,campaign_id,site_key,name,site_type,description,created_by)
 values(site,c,'kandra','Revolutionen i Kandra','town','Höstens skörd är borta. Följ spannmålskärrornas spår genom staden.',z);
 for a in select * from (values
 ('krigare','Signe Portvakt','Människa','Krigare','Bredsvärd',16,14,12,'Upptäcka fara','Ringbrynja'),
 ('magiker','Mira Glöd','Människa','Magiker','Trästav',11,12,17,'Läsa och skriva',''),
 ('tjuv','Nattvind','Människa','Tjuv','Dolk',12,17,11,'Smyga','Läder'),
 ('anka','Kvack Saltvinge','Anka','Sjöfarare','Kortsvärd',13,15,12,'Simma','Läder')
 ) v(key,name,race,job,weapon,kp,smi,psy,skill,armor) loop
  ch:=kandra.id('char-'||a.key); u:=case when a.key='krigare' then z else kandra.id('user-'||a.key) end;
  select * into strict w from public.rule_weapons where lower(name)=lower(a.weapon) order by sort_order,id limit 1;
  eq:=jsonb_build_object('rightHand',jsonb_build_object('kind','weapon','itemId','hand-1','hands',1));
  select coalesce(jsonb_agg(jsonb_build_object('equipId','body-1','armorTypeId',id,'armorTypeKey',type_key,
    'name',name,'materialKey','standard','abs',absorption,'bep',bep,'baseAbs',absorption,'baseBep',bep)),'[]') into arr
    from (select * from public.rule_armor_types where lower(name)=lower(a.armor) order by sort_order,id limit 1) armor;
  if arr<>'[]' then eq:=eq||'{"torso":{"kind":"armor","itemId":"body-1"}}'; end if;
  select jsonb_object_agg(k,jsonb_build_object('v',v,'g','')) into d from
   (values ('Styrka',a.kp),('Fysik',a.kp),('Storlek',12),('Smidighet',a.smi),('Intelligens',14),('Psykisk kraft',a.psy),('Karisma',12)) b(k,v);
  insert into public.characters(id,campaign_id,owner_id,name,created_by,data) values(ch,c,u,a.name,z,
    jsonb_build_object('id','kandra-'||a.key,'identity',jsonb_build_object('namn',a.name,'ras',a.race,'yrke',a.job,'kon',''),
    'icon',case a.key when 'anka' then '🦆' when 'magiker' then '🔥' when 'tjuv' then '🗝️' else '⚔️' end,
    'base',d,'derived','{}'::jsonb,'live',jsonb_build_object('KP',a.kp,'KPmax',a.kp,'PSY',a.psy,'PSYmax',a.psy,'Mynt',20),
    'skills',jsonb_build_array(jsonb_build_object('name',a.skill,'fv',14,'erf',0)),
    'weapons',jsonb_build_array(jsonb_build_object('equipId','hand-1','weaponId',w.id,'name',w.name,'fv',14,'erf',0,
    'handling',w.handling,'weaponClass',w.weapon_class,'damage',w.damage,'bv',w.bv,'length',w.weapon_length)),
    'armor',arr,'currentEquipment',eq,'equipment',jsonb_build_array(jsonb_build_object('name','Rep','amount',1)),
    'languages','[{"name":"Västin","speak":4,"readwrite":3}]'::jsonb,
    'spells',case when a.key='magiker' then (select jsonb_agg(jsonb_build_object('rule_id',id,'name',name,'fv',13,'erf',0) order by spell_key)
      from public.rule_spells where spell_key in ('hela','eld')) else '[]'::jsonb end));
 end loop;
 for a in select * from (values
 ('gata','Barrikadgatan','outdoor',0.12),('vardshus','Den spruckna lyktan','indoor',0.45),
 ('krypta','Katakomberna','underground',0.72)) v(key,name,env,dark) loop
  m:=kandra.id('map-'||a.key);
  insert into public.campaign_maps(id,campaign_id,site_id,name,image_path,width,height,player_visible,pixels_per_meter,created_by,sort_order,first_activated_at)
   values(m,c,site,a.name,c::text||'/'||m::text||'/map.webp',1100,800,true,40,z,n,stamp);
  insert into public.campaign_map_academy(map_id,campaign_id,configuration,revision) values(m,c,
    jsonb_build_object('version',1,'environment',a.env,'darkness',a.dark,'pixelsPerMeter',40,'geometry','[]'::jsonb,
    'lights',jsonb_build_array(jsonb_build_object('id','lyktan','type','fackla','name','Vaktens fackla','on',true,
    'position','[390,360]'::jsonb,'color','#ffac54','intensity',1,'range',6,'height',1.5,'aperture',360,'motion',0.35))),1);
  n:=n+1;
 end loop;
 for a in select * from (values
 ('torget','Spannmålstorget','gata','outdoor','explored','Bagarna samlas runt tomma mjölsäckar.','Vagnens sigill är förfalskat.'),
 ('barrikad','Stadsvaktens barrikad','gata','outdoor','unexplored','Vagnar spärrar vägen till vaktkuren.','Bakom kärran står en armborstskytt.'),
 ('vard','Värdshusets sal','vardshus','building','explored','En kurir väntar vid bordet.','Kuriren känner lösenordet.'),
 ('vakt','Stadsvaktens skrivkammare','vardshus','room','unknown','En liggare ligger uppslagen vid porten.','Under liggaren finns förrådsnyckeln.'),
 ('krypt','Underjordiska valvet','krypta','passage','explored','Ett varmt sken syns i valvet.','Det finns färska hjulspår.'),
 ('mote','Hemliga mötesrummet','krypta','room','unknown','Här ligger stadens saknade spannmål.','En andra kurir gömmer sig bakom pelaren.')
 ) v(key,name,mapkey,kind,status,story,secret) loop
  m:=kandra.id('map-'||a.mapkey);loc:=kandra.id('place-'||a.key);
  insert into public.campaign_locations(id,campaign_id,site_id,location_key,name,location_type,created_by) values(loc,c,site,a.key,a.name,a.kind,z);
  insert into public.campaign_location_state(location_id,campaign_id,status) values(loc,c,a.status)
    on conflict(location_id) do update set status=excluded.status;
  insert into public.campaign_location_player_texts(location_id,campaign_id,player_description,body,player_visible) values(loc,c,a.story,a.story,true)
    on conflict(location_id) do update set player_description=excluded.player_description,body=excluded.body,player_visible=true;
  insert into public.campaign_location_gm_notes(location_id,campaign_id,gm_description,body) values(loc,c,a.secret,a.secret)
    on conflict(location_id) do update set gm_description=excluded.gm_description,body=excluded.body;
  insert into public.campaign_map_areas(id,campaign_id,map_id,location_id,shape_type,shape_data) values(kandra.id('area-'||a.key),c,m,loc,'rect',
     jsonb_build_object('x',case when a.status='explored' then 0 else 550 end,'y',0,'width',550,'height',800));
 end loop;
 insert into public.campaign_map_settings(campaign_id,active_map_id,updated_by) values(c,kandra.id('map-gata'),z)
  on conflict(campaign_id) do update set active_map_id=excluded.active_map_id;
 for a in select * from (values
 ('gata','Sandsäcksbarrikad',590,350,true,true),('gata','Fackla',420,400,false,true),
 ('vardshus','Träbord',320,320,true,true),('vardshus','Trästol',380,320,false,true),
 ('vardshus','Enkel trädörr',550,390,true,true),('krypta','Beslagen skattkista',740,490,true,false),
 ('krypta','Stenpelare',450,180,true,true),('krypta','Lykta',310,350,false,true)
 ) v(mapkey,obj,x,y,solid,visible) loop
  select id into strict u from public.arcane_object_definitions where name=a.obj and active and campaign_id is null;
  insert into public.campaign_map_objects(id,campaign_id,map_id,object_definition_id,x,y,movement_blocking,light_blocking,player_visible,created_by)
   values(kandra.id('object-'||a.obj),c,kandra.id('map-'||a.mapkey),u,a.x,a.y,a.solid,a.solid,a.visible,z);
 end loop;
 insert into public.campaign_map_objects(id,campaign_id,map_id,object_definition_id,x,y,movement_blocking,light_blocking,player_visible,created_by,live,prepared_id)
  select kandra.id('live-'||id),c,map_id,object_definition_id,x,y,movement_blocking,light_blocking,player_visible,z,true,id
   from public.campaign_map_objects where campaign_id=c and not live;
 update public.campaign_maps set objects_initialized_at=stamp where campaign_id=c;
 for a in select * from (values ('bud','Kurirens sigill','torget','astrid.webp',true),
  ('brev','Kaptenens kontakt','torget','lyra.webp',false),('karta','Vägen under staden','vard','kryptan.webp',true)) v(key,title,place,file,visible) loop
  insert into public.campaign_images(id,campaign_id,title,storage_bucket,storage_path,mime_type)
   values(kandra.id('image-'||a.key),c,a.title,'campaign-location-assets',c::text||'/kandra/'||a.file,'image/webp');
  insert into public.campaign_image_links(id,campaign_id,image_id,object_type,object_id,player_visible)
   values(kandra.id('link-'||a.key),c,kandra.id('image-'||a.key),'place',kandra.id('place-'||a.place),a.visible);
 end loop;
 insert into public.game_sessions(id,campaign_id,title,adventure_name,session_date,status,started_at,ended_at,started_by,ended_by)
 values(hist,c,'Budet vid porten','Revolutionen i Kandra','2026-11-15','closed',stamp,stamp+interval '2 hours',gm,gm);
 perform set_config('request.jwt.claim.sub',gm::text,true);
 perform public.messenger_send(c,null,'Mellan mötena: kuriren väntar på torget.',kandra.id('letter-after'));
 insert into public.game_sessions(id,campaign_id,title,adventure_name,session_date,status,started_at,started_by)
 values(meeting,c,'Spannmålsupproret','Revolutionen i Kandra','2026-11-22','active',stamp+interval '7 days',z);
 insert into public.game_session_participants(campaign_id,session_id,character_id,character_name_snapshot)
 select c,meeting,id,name from public.characters where campaign_id=c;
 perform public.messenger_send(c,null,'Barrikaden är rest. Håll ihop.',kandra.id('letter-group'));
 perform set_config('request.jwt.claim.sub',kandra.id('user-tjuv')::text,true);
 msg:=public.messenger_send(c,kandra.id('user-magiker'),'Sigillet ligger under bordet.',kandra.id('letter-private'));
 perform set_config('request.jwt.claim.sub',kandra.id('user-magiker')::text,true);
 perform public.messenger_ack(c,array[msg],true);
 perform public.messenger_send(c,z,'Jag har hittat liggaren.',kandra.id('letter-zeus'));
 for a in select * from (values ('krigare',2,4),('magiker',3,4),('tjuv',2,5),('anka',3,5)) v(key,q,r) loop
  ch:=kandra.id('char-'||a.key);
  insert into public.adventure_map_figures(id,campaign_id,session_id,map_id,character_id,name,q,r)
   select kandra.id('figure-'||a.key),c,meeting,kandra.id('map-gata'),id,name,a.q,a.r from public.characters where id=ch and campaign_id=c;
  insert into public.campaign_map_character_positions(campaign_id,map_id,character_id,position)
   values(c,kandra.id('map-gata'),ch,jsonb_build_array((a.q+a.r*0.5)*40*sqrt(3),a.r*60));
 end loop;
 for a in select * from (values ('vakt','Portvakten',6,4,true,'Spjut'),('skytt','Skymningsskytten',7,5,false,'Kortbåge')) v(key,name,q,r,visible,weapon) loop
  insert into public.campaign_monsters(id,campaign_id,monster_key,name,quantity,actor_kind,player_visible,active,race,attributes,weapons,created_by)
   values(kandra.id('enemy-'||a.key),c,a.key,a.name,1,'enemy',a.visible,true,'Människa',
   '{"STY":13,"FYS":12,"SMI":14,"KP":12}',jsonb_build_array(jsonb_build_object('name',a.weapon,'fv',12,'damage','1T6')),z);
  insert into public.adventure_map_figures(id,campaign_id,session_id,map_id,monster_id,name,q,r,player_visible)
   values(kandra.id('figure-'||a.key),c,meeting,kandra.id('map-gata'),kandra.id('enemy-'||a.key),a.name,a.q,a.r,a.visible);
 end loop;
 for a in select * from (values ('badge','badge','Kurirens öga','arcane-map-crossed-swords'),('brons','award','Portens försvarare · brons','arcane-award-frame-bronze'),
 ('silver','award','Portens försvarare · silver','arcane-award-frame-silver'),('guld','award','Portens försvarare · guld','arcane-award-frame-gold'),
 ('medalj','medal','Spannmålsupproret','arcane-adventure-medal-handelsfursten-v1')) v(key,category,name,art) loop
  insert into public.honor_definitions(id,campaign_id,name,type,category,image_asset_id,status,visibility,created_by,tier_criteria)
   values(kandra.id('honor-'||a.key),c,a.name,case when a.category='medal' then 'adventure' else 'achievement' end,a.category,a.art,'active','public',z,
   '{"bronze":"Spåra ett bud","silver":"Skydda två bud","gold":"Rädda tre bud"}');
  insert into public.honor_grants(id,honor_id,character_id,granted_by,granted_at,reason,earned_gold_stars)
   select kandra.id('grant-'||a.key||'-'||x.key),kandra.id('honor-'||a.key),kandra.id('char-'||x.key),gm,stamp+interval '7 days','Insats vid Silverporten',
   case when a.category='badge' then x.stars else 0 end from (values ('krigare',1),('magiker',2),('anka',3)) x(key,stars)
   where a.category='badge' or x.key='krigare';
 end loop;
 insert into kandra.installation(version) values(1);
end $seed$;
commit;
