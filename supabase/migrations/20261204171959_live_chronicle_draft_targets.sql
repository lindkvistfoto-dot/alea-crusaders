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
          'public','manual','draft','award','{"gold":"5 bekräftade huvudträffar under samma spelmöte","bronze":"3 bekräftade huvudträffar under samma spelmöte","silver":"4 bekräftade huvudträffar under samma spelmöte"}'::jsonb,author)
  on conflict (id) do update set
    name=excluded.name,description=excluded.description,requirement_text=excluded.requirement_text,
    tier_criteria=excluded.tier_criteria,updated_at=now()
  where honor_definitions.name='Headshot'
    and honor_definitions.created_at='2026-10-25 11:31:12.453075+00'::timestamptz
    and honor_definitions.updated_at=honor_definitions.created_at
    and honor_definitions.created_by=excluded.created_by
    and honor_definitions.category='award' and honor_definitions.type='achievement'
    and honor_definitions.status='draft' and honor_definitions.grant_mode='manual'
    and honor_definitions.campaign_id is null and honor_definitions.adventure_id is null
    and honor_definitions.image_asset_id is null and honor_definitions.image_revision=0
    and honor_definitions.preview_variant_id is null and honor_definitions.published_variant_id is null
    and honor_definitions.tier_criteria='{}'::jsonb
    and not exists (select from public.honor_grants g where g.honor_id=honor_definitions.id)
    and not exists (select from public.honor_relief_variants v where v.honor_id=honor_definitions.id);
  if not found then raise exception 'The earlier Headshot draft changed. No catalog changes applied.'; end if;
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
