-- A hidden room cache becomes the party's stock on award. Keep the same row
-- and freeze its contents so closing a room or changing a rule cannot erase it.
do $install$
begin
create table private.room_treasures (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  location_id uuid,
  event_id uuid,
  name text not null,
  description text not null default '',
  items jsonb not null,
  revision integer not null default 1,
  awarded_at timestamptz,
  distributions jsonb not null default '[]',
  foreign key (location_id,campaign_id) references public.campaign_locations(id,campaign_id)
    on delete set null (location_id),
  foreign key (event_id,campaign_id) references public.campaign_events(id,campaign_id)
    on delete set null (event_id)
);
create index room_treasures_location on private.room_treasures(campaign_id,location_id);
create index room_treasures_event on private.room_treasures(event_id) where event_id is not null;
revoke all on private.room_treasures from public,anon,authenticated;

-- Copy only the instance fields used by the character sheet and combat.
-- Neither the catalog's GM notes nor arbitrary client-supplied gear is copied.
create function private.treasure_gear(kind text, source_id uuid) returns jsonb
language plpgsql stable set search_path='' as $fn$
declare
  target text;
  gear jsonb;
  magic public.rule_magic_artifacts;
  powers jsonb;
  base_id uuid := source_id;
  base_kind text := kind;
begin
  if kind='artifact' then
    select * into magic from public.rule_magic_artifacts where id=source_id and active;
    if not found then raise exception 'Välj en aktiv artefakt.'; end if;
    base_kind := magic.base_kind;
    base_id := magic.base_item_id;
  end if;

  if base_kind='weapon' then
    target := 'weapons';
    select jsonb_build_object(
      'weaponTypeId',w.id,'weapon_id',w.id,'weaponCategory',w.category,'name',w.name,
      'handling',w.handling,'strengthGroup',w.strength_group,'damage',w.damage,
      'length',w.weapon_length,'bep',w.bep,'weight',w.bep,'bv',w.bv,'weaponType',w.weapon_type,
      'price',w.price,'range',w.range_text,'reloadRounds',w.reload_rounds,'tags',w.tags,
      'masterNotes',w.notes,'projectileKey',w.projectile_key,'skillId',w.skill_id,
      'skillName',coalesce(s.name,''),'iconKey',w.icon_key,'icon_key',w.icon_key,
      'weaponClass',w.weapon_class,'materialKey','standard','material','Standard',
      'fv','','erf',0,'isMagical',w.is_magical
    ) into gear from public.rule_weapons w left join public.rule_skills s on s.id=w.skill_id
    where w.id=base_id;
  elsif base_kind='armor' then
    target := 'armor';
    select jsonb_build_object('armorTypeId',a.id,'armorTypeKey',a.type_key,
      'materialKey','standard','material','Standard','abs',a.absorption,'bep',a.bep,
      'baseAbs',a.absorption,'baseBep',a.bep,'magicBlocking',false)
      into gear from public.rule_armor_types a where a.id=base_id;
  elsif base_kind='shield' then
    target := 'shields';
    select jsonb_build_object('shieldTypeId',s.id,'shieldKey',s.shield_key,'shield_id',s.id,
      'bv',s.bv,'bep',s.bep,'abs',s.absorption,'size_class',s.size_class,
      'icon_key',s.icon_key,'skill_id',s.skill_id,'passive_coverage',s.passive_coverage,
      'projectile_block_min',s.projectile_block_min,'projectile_block_max',s.projectile_block_max,
      'can_parry_thrown',s.can_parry_thrown,'destruction_chance_per_excess',s.destruction_chance_per_excess,
      'price',s.price,'fv','','erf',0)
      into gear from public.rule_shields s where s.id=base_id;
  elsif base_kind='equipment' then
    target := 'equipment';
    select jsonb_build_object('name',s.name,'bep',coalesce(s.bep,0),
      'shopItemKey',s.item_key,'itemKey',s.item_key,'shopSourceId',s.id,'purchaseKind',s.purchase_kind,
      'can_carry',s.can_carry,'isMagical',s.is_magical)
      into gear from public.rule_shop_items s
      where s.id=base_id and s.active and (kind='artifact' or s.purchase_kind='equipment');
  elsif kind='artifact' and base_kind is null then
    target := 'equipment';
    gear := '{"bep":0}';
  end if;
  if gear is null then raise exception 'Grundföremålet saknas i registret.'; end if;

  if kind='artifact' then
    -- Same instance format as features/character/magic-create.js.
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',gen_random_uuid(),'property_key',d.property_key,'property_name',d.name,
      'kind',d.kind,'spell_id',p.spell_id,'spell_key',s.spell_key,'spell_name',s.name,
      'effect_grade',p.effect_grade,'effect_multiplier',p.effect_multiplier,
      'cast_mode',p.cast_mode,'fixed_fv',case when d.property_key<>'magic_battery' then coalesce(p.fixed_fv,5) end,
      'battery_grade_mode',p.battery_grade_mode,'battery_grade_dice',p.battery_grade_dice,
      'battery_loaded',null,'recharge_rule',p.recharge_rule,'psy_source',p.psy_source,
      'activation',p.activation,'max_charges',magic.max_charges,'charges_remaining',magic.max_charges,
      'charge_cost',p.charge_cost,'uses_per_day',p.uses_per_day,'uses_today',0,'last_used_day',null,
      'manual_locked',false,'target_attribute',p.target_attribute,'bonus_value',p.bonus_value,
      'duration_text',p.duration_text,'target_text',p.target_text,'details',p.details
    ) order by p.sort_order,p.id),'[]') into powers
    from public.rule_magic_artifact_powers p
    join public.rule_magic_property_definitions d on d.id=p.property_id
    left join public.rule_spells s on s.id=p.spell_id
    where p.artifact_id=magic.id and p.active;
    gear := gear || jsonb_build_object('name',magic.name,'isMagical',true,'magicPowers',powers,
      'itemSubtype',magic.item_type,'magicProperties',magic.magic_properties,
      'activation',magic.activation,'magicBonus',magic.magic_bonus,'appearance',magic.appearance,
      'maxCharges',magic.max_charges,'usesPerDay',magic.uses_per_day,'valueSM',magic.value_sm);
  end if;
  return jsonb_build_object('target',target,'gear',gear);
end $fn$;

create function private.treasure_items(entries jsonb, previous_items jsonb, admin boolean)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare
  result jsonb := '[]';
  entry jsonb;
  kind text;
  qty integer;
  currency text;
  title text;
  price numeric;
  bep numeric;
  source_id uuid;
  snapshot jsonb;
  details jsonb;
  previous record;
begin
  if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 100 then
    raise exception 'En skatt måste innehålla 1–100 rader.';
  end if;
  for entry in select value from jsonb_array_elements(entries) loop
    kind := entry->>'kind';
    if jsonb_typeof(entry->'quantity') is distinct from 'number'
       or entry->>'quantity' !~ '^[1-9][0-9]{0,5}$' then
      raise exception 'Ange ett positivt heltal som antal.';
    end if;
    qty := (entry->>'quantity')::integer;
    if qty > (case kind when 'coin' then 999999 when 'artifact' then 1 when 'weapon' then 100 else 9999 end) then
      raise exception 'För stort antal på skattraden.';
    end if;
    if kind='coin' then
      currency := entry->>'currency';
      if currency is null or currency not in ('GM','SM','KM') then raise exception 'Okänd myntsort.'; end if;
      details := jsonb_build_object('currency',currency,'name',
        case currency when 'GM' then 'Guldmynt' when 'SM' then 'Silvermynt' else 'Kopparmynt' end);
    elsif kind in ('item','jewel') then
      title := btrim(entry->>'name');
      if jsonb_typeof(entry->'name') is distinct from 'string' or length(title) not between 1 and 160 then
        raise exception 'Ange föremålets namn (1–160 tecken).';
      end if;
      price := nullif(entry->>'value_sm','')::numeric;
      bep := coalesce(nullif(entry->>'bep','')::numeric,0);
      if price not between 0 and 99999999 or price<>round(price,2)
         or bep not between 0 and 9999 or bep<>round(bep,2) then
        raise exception 'Kontrollera värde och BEP. Ange högst två decimaler.';
      end if;
      details := jsonb_build_object('name',title,'value_sm',price,'bep',bep);
    elsif kind in ('equipment','weapon','artifact') then
      source_id := (entry->>'catalog_id')::uuid;
      if kind='artifact' and admin is not true then
        -- A GM can keep an existing instance without access to the admin-only
        -- artifact register. Consume each matching draft row at most once.
        select value,n into previous from jsonb_array_elements(previous_items) with ordinality a(value,n)
          where value->>'kind'='artifact' and value->>'catalog_id'=source_id::text limit 1;
        if not found then raise exception 'Bara en administratör får lägga in en ny artefakt.'; end if;
        snapshot := previous.value->'snapshot';
        previous_items := previous_items - (previous.n::integer-1);
      else
        snapshot := private.treasure_gear(kind,source_id);
      end if;
      details := jsonb_build_object('name',snapshot#>>'{gear,name}','catalog_id',source_id,'snapshot',snapshot);
    else
      raise exception 'Okänd typ av föremål.';
    end if;
    result := result || (jsonb_build_object('kind',kind,'quantity',qty,'remaining',qty) || details);
  end loop;
  return result;
end $fn$;

-- Build a new sheet from the locked current row, never from a browser copy.
create function private.treasure_receive(sheet jsonb, entry jsonb, qty integer)
returns jsonb language plpgsql volatile set search_path='' as $fn$
declare
  kind text := entry->>'kind';
  coins jsonb;
  carried jsonb;
  currency text;
  zeroes constant jsonb := '{"GM":0,"SM":0,"KM":0}';
  gear jsonb;
  target text;
  stock jsonb;
  ammo jsonb;
  slot integer;
begin
  if jsonb_typeof(sheet) is distinct from 'object' then raise exception 'Felaktigt rollformulär.'; end if;
  if kind='coin' then
    currency := entry->>'currency';
    coins := coalesce(sheet->'coins','{}');
    carried := coalesce(coins->'carried',jsonb_build_object('SM',coalesce((sheet#>>'{live,Mynt}')::bigint,0)));
    if jsonb_typeof(coins)<>'object' or jsonb_typeof(carried)<>'object' then
      raise exception 'Kontrollera mynten på rollformuläret.';
    end if;
    carried := zeroes || carried;
    carried := jsonb_set(carried,array[currency],to_jsonb(coalesce((carried->>currency)::bigint,0)+qty));
    sheet := jsonb_set(sheet,'{coins}',jsonb_build_object('stored',zeroes) || coins || jsonb_build_object('carried',carried));
  else
    if kind in ('item','jewel') then
      target := 'equipment';
      gear := jsonb_build_object('name',entry->>'name','bep',entry->'bep',
        'itemSubtype',kind,'valueSM',entry->'value_sm');
    else
      target := entry#>>'{snapshot,target}';
      gear := entry#>'{snapshot,gear}';
    end if;
    stock := coalesce(sheet->target,'[]');
    if jsonb_typeof(stock)<>'array' then raise exception 'Kontrollera utrustningen på rollformuläret.'; end if;
    if target='equipment' then
      -- A stack has one identity. Weapons and magical artifacts are individual.
      stock := stock || (gear || jsonb_build_object('equipId',gen_random_uuid(),'count',qty));
    else
      stock := stock || (select jsonb_agg(gear || jsonb_build_object('equipId',gen_random_uuid())) from generate_series(1,qty));
    end if;
    sheet := jsonb_set(sheet,array[target],stock);
    -- A thrown weapon is both an instance and one unit of projectile stock.
    if gear->>'weaponCategory'='thrown' and gear->>'projectileKey' is not null then
      ammo := coalesce(sheet->'projectiles','[]');
      select n-1 into slot from jsonb_array_elements(ammo) with ordinality a(value,n)
        where value->>'projectileKey'=gear->>'projectileKey' limit 1;
      if found then
        ammo := jsonb_set(ammo,array[slot::text,'count'],to_jsonb(coalesce((ammo->slot->>'count')::int,0)+qty));
      else
        ammo := ammo || jsonb_build_object('projectileKey',gear->>'projectileKey','name',gear->>'name','count',qty);
      end if;
      sheet := jsonb_set(sheet,'{projectiles}',ammo);
    end if;
  end if;
  return sheet || jsonb_build_object('inventoryRevision',coalesce((sheet->>'inventoryRevision')::bigint,0)+1);
end $fn$;

create function private.treasure_view(t private.room_treasures, manager boolean)
returns jsonb language sql immutable set search_path='' as $fn$
  select jsonb_build_object(
    'id',t.id,'campaign_id',t.campaign_id,'revision',t.revision,'name',t.name,
    'description',t.description,'awarded_at',t.awarded_at,
    'items',(select jsonb_agg(case when manager then value-'snapshot' else value-'snapshot'-'catalog_id' end order by n)
      from jsonb_array_elements(t.items) with ordinality a(value,n)),
    'distributions',case when manager then t.distributions else
      (select coalesce(jsonb_agg(value-'character_id' order by n),'[]')
        from jsonb_array_elements(t.distributions) with ordinality a(value,n)) end
  ) || case when manager then jsonb_build_object('location_id',t.location_id,'event_id',t.event_id)
       else '{}'::jsonb end
$fn$;

create function public.read_room_treasures(p_campaign uuid, p_location uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare
  manager boolean := private.is_admin() or private.is_campaign_gm(p_campaign);
begin
  if auth.uid() is null or (manager is not true and
     (p_location is not null or private.is_campaign_member(p_campaign) is not true)) then
    raise exception 'Behörighet saknas.' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(private.treasure_view(t,manager)
    order by t.awarded_at desc nulls first,t.name,t.id),'[]')
    from private.room_treasures t
    where t.campaign_id=p_campaign and (p_location is null or t.location_id=p_location)
      and (manager or t.awarded_at is not null));
end $fn$;

create function public.manage_room_treasure(
  p_campaign uuid, p_action text, p_id uuid, p_revision integer, p_data jsonb
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
  t private.room_treasures;
  recipient public.characters;
  item_index integer;
  qty integer;
  available integer;
  entry jsonb;
begin
  if auth.uid() is null or (private.is_admin() or private.is_campaign_gm(p_campaign)) is not true then
    raise exception 'Bara SL eller administratör får hantera skatter.' using errcode='42501';
  end if;

  -- One lock and one revision for editing, awarding and distributing. A retried
  -- command or a second window can never issue the same stock twice.
  if p_id is not null then
    select * into t from private.room_treasures where id=p_id and campaign_id=p_campaign for update;
    if not found or p_revision is distinct from t.revision then
      raise exception 'Skatten har ändrats eller tagits bort. Uppdatera listan.';
    end if;
  elsif p_action is distinct from 'save' or p_revision is distinct from 0 then
    raise exception 'Välj en sparad skatt.';
  end if;

  if p_action in ('save','delete','award') and t.awarded_at is not null then
    raise exception 'Gruppen har redan fått skatten.';
  end if;

  if p_action='save' then
    t.location_id := (p_data->>'location_id')::uuid;
    t.event_id := nullif(p_data->>'event_id','')::uuid;
    t.name := btrim(p_data->>'name');
    t.description := btrim(coalesce(p_data->>'description',''));
    if jsonb_typeof(p_data->'name') is distinct from 'string' or length(t.name) not between 1 and 160
       or jsonb_typeof(p_data->'description') not in ('string','null')
       or length(t.description)>2000 then
      raise exception 'Ange skattens namn (1–160 tecken) och högst 2 000 tecken beskrivning.';
    end if;
    if not exists(select from public.campaign_locations where id=t.location_id and campaign_id=p_campaign) then
      raise exception 'Välj ett rum i kampanjen.';
    end if;
    if t.event_id is not null and not exists(select from public.campaign_events where id=t.event_id and campaign_id=p_campaign) then
      raise exception 'Välj en händelse i kampanjen.';
    end if;
    t.items := private.treasure_items(p_data->'items',t.items,private.is_admin());
    if p_id is null then
      insert into private.room_treasures(campaign_id,location_id,event_id,name,description,items)
        values(p_campaign,t.location_id,t.event_id,t.name,t.description,t.items) returning * into t;
    else
      update private.room_treasures set location_id=t.location_id,event_id=t.event_id,name=t.name,
        description=t.description,items=t.items,revision=revision+1 where id=t.id returning * into t;
    end if;
  elsif p_action='delete' then
    delete from private.room_treasures where id=t.id;
    return null;
  elsif p_action='award' then
    if t.location_id is null then raise exception 'Koppla skatten till ett rum först.'; end if;
    update private.room_treasures set awarded_at=now(),revision=revision+1 where id=t.id returning * into t;
  elsif p_action='distribute' then
    if t.awarded_at is null then raise exception 'Tilldela skatten till gruppen först.'; end if;
    if jsonb_typeof(p_data->'index') is distinct from 'number' or p_data->>'index' !~ '^[0-9]{1,2}$'
       or jsonb_typeof(p_data->'quantity') is distinct from 'number' or p_data->>'quantity' !~ '^[1-9][0-9]{0,5}$' then
      raise exception 'Välj en skattrad och ett positivt heltal som antal.';
    end if;
    item_index := (p_data->>'index')::integer;
    qty := (p_data->>'quantity')::integer;
    entry := t.items->item_index;
    available := (entry->>'remaining')::integer;
    if available is null or qty>available then raise exception 'Det finns inte så många kvar i gruppens skatt.'; end if;
    select * into recipient from public.characters
      where id=(p_data->>'character_id')::uuid and campaign_id=p_campaign and not is_npc for update;
    if not found then raise exception 'Välj en rollperson i kampanjen.'; end if;
    update public.characters set data=private.treasure_receive(recipient.data,entry,qty),updated_at=now()
      where id=recipient.id;
    update private.room_treasures set revision=revision+1,
      items=jsonb_set(items,array[item_index::text,'remaining'],to_jsonb(available-qty)),
      distributions=distributions || jsonb_build_object('index',item_index,'quantity',qty,
        'character_id',recipient.id,'name',recipient.name)
      where id=t.id returning * into t;
  else
    raise exception 'Okänd skattåtgärd.';
  end if;
  return private.treasure_view(t,true);
end $fn$;

revoke all on function private.treasure_gear(text,uuid),private.treasure_items(jsonb,jsonb,boolean),
  private.treasure_receive(jsonb,jsonb,integer),private.treasure_view(private.room_treasures,boolean),
  public.read_room_treasures(uuid,uuid),public.manage_room_treasure(uuid,text,uuid,integer,jsonb)
  from public,anon,authenticated;
grant execute on function public.read_room_treasures(uuid,uuid),public.manage_room_treasure(uuid,text,uuid,integer,jsonb)
  to authenticated;
end $install$;
