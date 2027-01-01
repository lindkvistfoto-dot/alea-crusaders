-- A gift is one transaction, including removal from worn slots. Ordinary
-- whole-sheet PATCH requests must not roll back a later gift or loot award.
do $install$
begin
create function private.guard_inventory_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
 if current_user in ('authenticated','anon') then
  if tg_op='INSERT' then
   new.data:=new.data-'inventoryRevision';
  elsif new.data->'inventoryRevision' is distinct from old.data->'inventoryRevision' then
   raise exception 'ALEA_INVENTORY_CONFLICT – Utrustningen har ändrats. Läs in aktuella värden.'
    using errcode='40001';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_inventory_revision() from public,anon,authenticated;
create trigger guard_inventory_revision before insert or update of data on public.characters
 for each row execute function private.guard_inventory_revision();

create function public.give_character_equipment(
 p_campaign uuid, p_from uuid, p_to uuid, p_group text, p_index integer,
 p_expected jsonb, p_amount integer, p_revision bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare
 manager boolean := coalesce(private.is_admin() or private.is_campaign_gm(p_campaign),false);
 src jsonb; dst jsonb; stock jsonb; received jsonb; worn jsonb;
 selected jsonb; expected jsonb; item jsonb; gift jsonb; slot text;
 projectile text; ammo jsonb; ammo_idx integer; reserved integer;
 available int; amount int; remaining int:=p_amount; row_ record; kind text;
begin
 if auth.uid() is null or not (manager or coalesce(private.is_campaign_member(p_campaign),false)) then
  raise exception 'Du saknar åtkomst till kampanjen.';
 end if;
 if p_from is null or p_to is null or p_from=p_to or p_index is null or p_index<0
    or p_group is null or p_group not in ('equipment','weapons','armor','shields','projectiles','artifacts')
    or p_amount is null or p_amount<1 then
  raise exception 'Välj ett föremål, ett giltigt antal och en annan rollperson.';
 end if;

 -- Same lock order for A -> B and B -> A. Check both identities and
 -- ownership under the locks, ignoring owner and NPC flags in sheet JSON.
 perform 1 from public.characters where campaign_id=p_campaign and id in (p_from,p_to)
  and not is_npc order by id for update;
 select data into src from public.characters where campaign_id=p_campaign and id=p_from
  and not is_npc and (manager or owner_id=auth.uid());
 select data into dst from public.characters where campaign_id=p_campaign and id=p_to and not is_npc;
 if jsonb_typeof(src) is distinct from 'object' or jsonb_typeof(dst) is distinct from 'object' then
  raise exception 'Kontrollera ägare och välj två rollpersoner i samma kampanj.';
 end if;
 if exists(select from public.combat_instances i join public.combatants a on a.combat_id=i.id
           where i.campaign_id=p_campaign and i.status in ('active','paused') and a.status<>'removed'
             and a.source_type='character' and a.source_id in (p_from,p_to)) then
  raise exception 'En av rollpersonerna deltar i en pågående strid.';
 end if;
 stock:=src->p_group;
 received:=coalesce(dst->p_group,'[]');
 worn:=coalesce(src->'currentEquipment','{}');
 if jsonb_typeof(stock) is distinct from 'array' or jsonb_typeof(received)<>'array'
    or jsonb_typeof(worn)<>'object' then
  raise exception 'Kontrollera rollpersonernas utrustning.';
 end if;

 -- The client supplies only an optimistic check. The transferred item,
 -- powers, image and available amount always come from the locked source.
 selected:=stock->p_index;
 expected:=p_expected;
 -- Older sheets receive transient defaults in ensureEquipmentState().
 if not selected?'equipId' then expected:=expected-'equipId'; end if;
 if p_group='weapons' then
  if not selected?'materialKey' then expected:=expected-'materialKey'; end if;
  if not selected?'material' then expected:=expected-'material'; end if;
 end if;
 if coalesce((src->>'inventoryRevision')::bigint,0) is distinct from p_revision
    or jsonb_typeof(selected) is distinct from 'object' or selected is distinct from expected
    or nullif(btrim(selected->>'name'),'') is null then
  raise exception 'Föremålet har ändrats. Välj det på nytt.';
 end if;
 kind:=case p_group when 'weapons' then 'weapon' when 'shields' then 'shield' else p_group end;

 -- A throwing weapon is also one projectile in the ammunition ledger.
 -- Reserve that unit when giving loose ammo and transfer both together.
 projectile:=coalesce(selected->>'projectileKey',selected->>'projectile_key');
 if projectile is not null and p_group='projectiles' then
  select count(*) into reserved from jsonb_array_elements(src->'weapons') w
   where w->>'weaponCategory'='thrown' and coalesce(w->>'projectileKey',w->>'projectile_key')=projectile;
  if reserved>0 and (select sum((p->>'count')::int) from jsonb_array_elements(stock) p
       where coalesce(p->>'projectileKey',p->>'projectile_key')=projectile)<reserved+p_amount::bigint then
   raise exception 'Ge kastvapnet som vapen. Projektilen följer med.';
  end if;
 elsif projectile is not null and p_group='weapons' and selected->>'weaponCategory'='thrown' then
  select n-1,v into ammo_idx,ammo from jsonb_array_elements(src->'projectiles') with ordinality p(v,n)
    where coalesce(v->>'projectileKey',v->>'projectile_key')=projectile and (v->>'count')::int>0
    order by n limit 1;
  if not found then raise exception 'Kastvapnet saknas bland tillgängliga projektiler.'; end if;
  src:=jsonb_set(src,array['projectiles',ammo_idx::text,'count'],to_jsonb((ammo->>'count')::int-1));
  select n-1 into ammo_idx from jsonb_array_elements(dst->'projectiles') with ordinality p(v,n)
    where coalesce(v->>'projectileKey',v->>'projectile_key')=projectile order by n limit 1;
  if found then
   dst:=jsonb_set(dst,array['projectiles',ammo_idx::text,'count'],
     to_jsonb(coalesce((dst->'projectiles'->ammo_idx->>'count')::int,0)+1));
  else
   dst:=jsonb_set(dst,'{projectiles}',coalesce(dst->'projectiles','[]')||jsonb_build_array(ammo||'{"count":1}'));
  end if;
 end if;

 -- Consume unused copies first. Keep original IDs on whole items and
 -- issue a new ID only when splitting a stack or resolving a collision.
 for row_ in
  select (e.ord-1)::int as idx, held, phase
  from jsonb_array_elements(stock) with ordinality as e(value,ord)
  cross join lateral (select exists(select from jsonb_each(worn) s
   where s.value->>'itemId'=e.value->>'equipId' and s.value->>'kind'=kind) as held) refs
  -- In phase zero leave one unit on each worn stack. If needed, a
  -- second pass hands over the last worn units and clears their slots.
  cross join generate_series(0,held::int) phase
  where e.ord-1=p_index or (p_group='equipment'
    and e.value-array['equipId','count','quantity']=selected-array['equipId','count','quantity'])
  order by phase, held, e.ord
 loop
  exit when remaining=0;
  item:=stock->row_.idx;
  available:=case p_group when 'equipment' then coalesce(item->>'count',item->>'quantity','1')::int
                           when 'projectiles' then coalesce(item->>'count','0')::int else 1 end;
  amount:=least(remaining,available-(row_.held and row_.phase=0)::int);
  if amount<=0 then continue; end if;
  gift:=item;
  if amount<available then
   if item->>'count' is null and item->>'quantity' is not null then
    item:=item||jsonb_build_object('quantity',available-amount);
    gift:=gift||jsonb_build_object('quantity',amount);
   else
    item:=item||jsonb_build_object('count',available-amount);
    gift:=gift||jsonb_build_object('count',amount);
   end if;
   stock:=jsonb_set(stock,array[row_.idx::text],item);
  else
   -- Keep array positions stable until the loop has finished.
   stock:=jsonb_set(stock,array[row_.idx::text],'null');
   for slot in select key from jsonb_each(worn)
                where value->>'kind'=kind and value->>'itemId'=item->>'equipId'
   loop
    worn:=jsonb_set(worn,array[slot],'null');
   end loop;
  end if;
  if p_group not in ('projectiles','artifacts') and (
    amount<available or coalesce(gift->>'equipId','') !~ '^[A-Za-z0-9._:-]+$'
    or exists(select from jsonb_array_elements(received) r where r->>'equipId'=gift->>'equipId')
  ) then
   gift:=gift||jsonb_build_object('equipId',gen_random_uuid());
  end if;
  received:=received||jsonb_build_array(gift);
  remaining:=remaining-amount;
 end loop;
 if remaining<>0 then raise exception 'Det finns inte så många exemplar kvar.'; end if;
 select coalesce(jsonb_agg(x.value order by x.ord),'[]') into stock
   from jsonb_array_elements(stock) with ordinality x(value,ord) where x.value<>'null';
 if src?'currentEquipment' then src:=jsonb_set(src,'{currentEquipment}',worn); end if;
 update public.characters set data=src||jsonb_build_object(p_group,stock,'inventoryRevision',p_revision+1),
  updated_at=now() where id=p_from;
 update public.characters set data=dst||jsonb_build_object(p_group,received,'inventoryRevision',
  coalesce((dst->>'inventoryRevision')::bigint,0)+1),updated_at=now() where id=p_to;
end $$;
revoke all on function public.give_character_equipment(uuid,uuid,uuid,text,integer,jsonb,integer,bigint) from public,anon,authenticated;
grant execute on function public.give_character_equipment(uuid,uuid,uuid,text,integer,jsonb,integer,bigint) to authenticated;
end $install$;
