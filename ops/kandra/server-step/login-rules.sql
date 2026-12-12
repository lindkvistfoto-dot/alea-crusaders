-- DEV only. The existing per-table RLS policies and read permissions apply.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
 if kandra.campaign() is distinct from '573a14eb-6ffe-4060-967f-f55354ce0495'::uuid
   or exists(select from pg_proc where pronamespace='public'::regnamespace and proname='kandra_login_rules') then
   raise exception 'Wrong campaign or an existing installation';
 end if;
end $guard$;

create function public.kandra_login_rules() returns json
language sql stable security invoker set search_path='' as $rules$
 select json_build_object(
  'rule_armor_materials',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_armor_materials order by sort_order,name) r),
  'rule_armor_types',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_armor_types order by sort_order,name) r),
  'rule_combat_fumbles',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_combat_fumbles where ruleset='dod_expert' and active=true order by table_key,roll_min,roll_max) r),
  'rule_effects',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_effects order by name) r),
  'rule_magic_schools',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_magic_schools order by sort_order,name) r),
  'rule_professions',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_professions order by sort_order,name) r),
  'rule_projectile_types',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_projectile_types order by sort_order,name) r),
  'rule_race_attributes',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_race_attributes order by race_id,sort_order) r),
  'rule_races',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_races order by sort_order,name) r),
  'rule_shields',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_shields order by sort_order,name) r),
  'rule_shop_items',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_shop_items order by category,sort_order,name) r),
  'rule_skills',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_skills order by type,name) r),
  'rule_social_stands',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_social_stands where ruleset='dod_expert' and active=true order by sort_order,name) r),
  'rule_spells',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_spells order by sort_order,name) r),
  'rule_weapon_materials',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_weapon_materials order by is_default desc,sort_order,name) r),
  'rule_weapons',(select coalesce(json_agg(r),'[]'::json) from (select * from public.rule_weapons order by category,sort_order,name) r)
 )
 where exists(select from public.campaign_members
   where campaign_id='573a14eb-6ffe-4060-967f-f55354ce0495' and user_id=auth.uid());
$rules$;
revoke all on function public.kandra_login_rules() from public,anon,authenticated;
grant execute on function public.kandra_login_rules() to authenticated;
notify pgrst,'reload schema';
