-- DEV only. The caller retains precisely the privileges of share_adventure_roll.
-- Each face still gets its own ordered revision and visibility checks.
create or replace function public.dev_share_adventure_rolls(p_encounter uuid,p_rolls jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare item jsonb;
begin
 if jsonb_typeof(p_rolls) is distinct from 'array' or jsonb_array_length(p_rolls) not between 1 and 8 then
   raise exception 'Ogiltig slagserie';
 end if;
 for item in select value from jsonb_array_elements(p_rolls) loop
   if (item->>'p_encounter')::uuid is distinct from p_encounter then
     raise exception 'Fel strid';
   end if;
   perform public.share_adventure_roll(p_encounter,(item->>'p_actor')::uuid,
     (item->>'p_target')::uuid,item->>'p_kind',item->>'p_stage',item->'p_faces',
     (item->>'p_confirmation')::boolean,item->>'p_outcome');
 end loop;
end $$;
revoke all on function public.dev_share_adventure_rolls(uuid,jsonb) from public,anon;
grant execute on function public.dev_share_adventure_rolls(uuid,jsonb) to authenticated;
