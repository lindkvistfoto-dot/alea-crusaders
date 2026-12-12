begin;
set local statement_timeout='8s';
select kandra.assert_dev(kandra.campaign());
select set_config('probe.gm',kandra.id('user-sl')::text,true),
 set_config('probe.player',kandra.id('user-magiker')::text,true);
set local role authenticated;
do $$
declare viewer text; rules json; t timestamptz; durations numeric[]:='{}';
begin
 foreach viewer in array array[current_setting('probe.gm'),current_setting('probe.player'),gen_random_uuid()::text] loop
  perform set_config('request.jwt.claim.sub',viewer,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated')::text,true);
  t=clock_timestamp();
  rules=public.kandra_login_rules();
  durations=array_append(durations,round(extract(epoch from clock_timestamp()-t)*1000,2));
  if viewer not in (current_setting('probe.gm'),current_setting('probe.player')) then
    if rules is not null then raise exception 'Unexpected access'; end if;
    continue;
  end if;
  if (select count(*) from json_object_keys(rules))<>16 then raise exception 'Incomplete catalogue';end if;
  if (rules->'rule_armor_materials')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_armor_materials r) then raise exception 'Different rule_armor_materials';end if;
  if (rules->'rule_armor_types')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_armor_types r) then raise exception 'Different rule_armor_types';end if;
  if (rules->'rule_combat_fumbles')::jsonb is distinct from (select coalesce(jsonb_agg(r order by table_key,roll_min,roll_max),'[]'::jsonb) from public.rule_combat_fumbles r where ruleset='dod_expert' and active=true) then raise exception 'Different rule_combat_fumbles';end if;
  if (rules->'rule_effects')::jsonb is distinct from (select coalesce(jsonb_agg(r order by name),'[]'::jsonb) from public.rule_effects r) then raise exception 'Different rule_effects';end if;
  if (rules->'rule_magic_schools')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_magic_schools r) then raise exception 'Different rule_magic_schools';end if;
  if (rules->'rule_professions')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_professions r) then raise exception 'Different rule_professions';end if;
  if (rules->'rule_projectile_types')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_projectile_types r) then raise exception 'Different rule_projectile_types';end if;
  if (rules->'rule_race_attributes')::jsonb is distinct from (select coalesce(jsonb_agg(r order by race_id,sort_order),'[]'::jsonb) from public.rule_race_attributes r) then raise exception 'Different rule_race_attributes';end if;
  if (rules->'rule_races')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_races r) then raise exception 'Different rule_races';end if;
  if (rules->'rule_shields')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_shields r) then raise exception 'Different rule_shields';end if;
  if (rules->'rule_shop_items')::jsonb is distinct from (select coalesce(jsonb_agg(r order by category,sort_order,name),'[]'::jsonb) from public.rule_shop_items r) then raise exception 'Different rule_shop_items';end if;
  if (rules->'rule_skills')::jsonb is distinct from (select coalesce(jsonb_agg(r order by type,name),'[]'::jsonb) from public.rule_skills r) then raise exception 'Different rule_skills';end if;
  if (rules->'rule_social_stands')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_social_stands r where ruleset='dod_expert' and active=true) then raise exception 'Different rule_social_stands';end if;
  if (rules->'rule_spells')::jsonb is distinct from (select coalesce(jsonb_agg(r order by sort_order,name),'[]'::jsonb) from public.rule_spells r) then raise exception 'Different rule_spells';end if;
  if (rules->'rule_weapon_materials')::jsonb is distinct from (select coalesce(jsonb_agg(r order by is_default desc,sort_order,name),'[]'::jsonb) from public.rule_weapon_materials r) then raise exception 'Different rule_weapon_materials';end if;
  if (rules->'rule_weapons')::jsonb is distinct from (select coalesce(jsonb_agg(r order by category,sort_order,name),'[]'::jsonb) from public.rule_weapons r) then raise exception 'Different rule_weapons';end if;
  perform set_config('probe.bytes',octet_length(rules::text)::text,true);
 end loop;
 perform set_config('probe.times',array_to_json(durations)::text,true);
end $$;
reset role;
select current_setting('probe.times')::json as durations_ms,current_setting('probe.bytes')::int as bytes;
rollback;
