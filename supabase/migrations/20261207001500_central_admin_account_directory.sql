-- Keep the role used by private.is_admin() under server-side control.
-- Existing profile display-name self-service remains subject to profiles_update RLS.
revoke update on table public.profiles from public, anon, authenticated;
revoke update (is_admin) on table public.profiles from public, anon, authenticated;
grant update (display_name) on table public.profiles to authenticated;

create or replace function public.read_admin_account_directory()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.is_admin() is distinct from true then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  -- Auth is canonical for existence; include accounts with a missing profile
  -- without falling back to email, metadata or other Auth account fields.
  return (
    select coalesce(jsonb_agg(
      jsonb_build_object('display_name', nullif(btrim(p.display_name), ''), 'is_admin', p.is_admin)
      order by lower(nullif(btrim(p.display_name), '')) nulls last, u.id
    ), '[]'::jsonb)
    from auth.users as u
    left join public.profiles as p on p.id = u.id
    where u.deleted_at is null
  );
end;
$$;

revoke all on function public.read_admin_account_directory() from public, anon, authenticated, service_role;
grant execute on function public.read_admin_account_directory() to authenticated;
