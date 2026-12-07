-- Creating a campaign is independent of player/client context; the creator
-- becomes its first GM in the same transaction. No play, map or session state
-- is read or changed.
create function public.create_campaign_from_admin(p_request_id uuid,p_name text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare creator uuid := auth.uid();
  name_clean text := btrim(p_name);
  saved_id uuid;
begin
  if creator is null or private.is_admin() is not true then
    raise exception 'Endast systemadministratörer kan lägga till kampanjer.' using errcode='42501';
  end if;
  if p_request_id is null or name_clean is null or char_length(name_clean) not between 1 and 120 then
    raise exception 'Skriv ett kampanjnamn på 1–120 tecken.' using errcode='22023';
  end if;
  insert into public.campaigns(id,name,created_by) values (p_request_id,name_clean,creator)
    on conflict(id) do nothing returning id into saved_id;
  if saved_id is null then
    select c.id into saved_id from public.campaigns c
      where c.id=p_request_id and c.name=name_clean and c.created_by=creator;
    if saved_id is null then
      raise exception 'Kampanjen kunde inte skapas. Försök igen.' using errcode='23505';
    end if;
    return saved_id; -- retry, not a second creation or a change to membership
  end if;
  insert into public.campaign_members(campaign_id,user_id,role) values(saved_id,creator,'gm');
  return saved_id;
end $$;

revoke all on function public.create_campaign_from_admin(uuid,text) from public,anon,authenticated;
grant execute on function public.create_campaign_from_admin(uuid,text) to authenticated;
