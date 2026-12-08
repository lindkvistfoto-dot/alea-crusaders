-- Release catalog metadata only. Retain the three drafts and their verified
-- authors through existing catalog entries. No campaign binding or grant.
-- The release publisher attaches verified CORE images after these targets exist.
do $catalog$
declare author uuid;
begin
  select created_by into strict author from public.honor_definitions where id='c6d630de-4a0c-4ec2-93ea-667f176f3230';
  if exists (select from public.honor_definitions where lower(name)=lower('Mitt i plymen')) then
    raise exception 'Catalog conflict for Mitt i plymen';
  end if;
  insert into public.honor_definitions
    (id,name,type,description,requirement_text,visibility,grant_mode,status,category,tier_criteria,created_by)
  values ('a3d613fb-6061-4bf9-ac99-00268e757df8','Mitt i plymen','achievement','Träffa motståndare i huvudet flera gånger under ett och samma spelmöte.','Samma rollperson och spelmöte: 3 bekräftade huvudträffar för brons, 4 för silver, 5 för guld. Bara högsta valören räknas. Ångrade träffar räknas inte.',
          'public','manual','draft','award','{"gold":"5 bekräftade huvudträffar under samma spelmöte","bronze":"3 bekräftade huvudträffar under samma spelmöte","silver":"4 bekräftade huvudträffar under samma spelmöte"}'::jsonb,author);
  select created_by into strict author from public.honor_definitions where id='78ea391e-fa3d-4f22-b6a2-c04705dc99d7';
  if exists (select from public.honor_definitions where lower(name)=lower('Orcherbane')) then
    raise exception 'Catalog conflict for Orcherbane';
  end if;
  insert into public.honor_definitions
    (id,name,type,description,requirement_text,visibility,grant_mode,status,category,tier_criteria,created_by)
  values ('8362b23b-d6aa-447f-94bf-d64a86d1cafe','Orcherbane','achievement','En trofé för den som besegrat orcher i strid.','Besegra 1, 10 eller 25 orcher.',
          'public','automatic','draft','badge','{"gold":"Besegra 25 orcher","bronze":"Besegra 1 orch","silver":"Besegra 10 orcher"}'::jsonb,author);
  insert into public.honor_relief_variants(id,honor_id,name,material,status,allow_overhang,created_by)
    values ('0960fc48-8884-45d0-992a-9f753bcb4262','8362b23b-d6aa-447f-94bf-d64a86d1cafe','Orcherbane – motiv','other','draft',false,author);
  update public.honor_definitions set preview_variant_id='0960fc48-8884-45d0-992a-9f753bcb4262' where id='8362b23b-d6aa-447f-94bf-d64a86d1cafe';
  select created_by into strict author from public.honor_definitions where id='78ea391e-fa3d-4f22-b6a2-c04705dc99d7';
  if exists (select from public.honor_definitions where lower(name)=lower('Skelettbane')) then
    raise exception 'Catalog conflict for Skelettbane';
  end if;
  insert into public.honor_definitions
    (id,name,type,description,requirement_text,visibility,grant_mode,status,category,tier_criteria,created_by)
  values ('a57b39bb-7b0d-404d-8b45-814e03f1c76a','Skelettbane','achievement','En trofé för den som besegrat skelett i strid.','Brons: 1. Silver: 10. Guld: 25.',
          'public','automatic','draft','badge','{"gold":"Besegra 25 skelett","bronze":"Besegra 1 skelett","silver":"Besegra 10 skelett"}'::jsonb,author);
  insert into public.honor_relief_variants(id,honor_id,name,material,status,allow_overhang,created_by)
    values ('8398496c-9c10-483a-9e16-41dbe33d80c8','a57b39bb-7b0d-404d-8b45-814e03f1c76a','Skelettbane – motiv','other','draft',false,author);
  update public.honor_definitions set preview_variant_id='8398496c-9c10-483a-9e16-41dbe33d80c8' where id='a57b39bb-7b0d-404d-8b45-814e03f1c76a';
end $catalog$;
