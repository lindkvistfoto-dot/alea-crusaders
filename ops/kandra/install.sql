-- Apply only via the DEV operator connection. Intentionally outside supabase/migrations.
begin;
do $guard$ begin
  if (select system_identifier from pg_catalog.pg_control_system()) <> 7692130048193495360 then
    raise exception 'Kandra requires the registered physical DEV database'; end if;
end $guard$;
create schema if not exists kandra;
revoke all on schema kandra from public, anon, authenticated;
create or replace function kandra.campaign() returns uuid language sql immutable as
$$ select '573a14eb-6ffe-4060-967f-f55354ce0495'::uuid $$;
create or replace function kandra.id(key text) returns uuid language sql immutable strict as
$$ select md5('kandra:v1:'||key)::uuid $$;
create or replace function kandra.assert_dev(c uuid) returns void language plpgsql as $$
begin
  if c is distinct from kandra.campaign() or
     (select system_identifier from pg_catalog.pg_control_system()) <> 7692130048193495360 then
    raise exception 'Wrong Kandra database or campaign' using errcode='42501';
  end if;
end $$;
do $setup$
declare c uuid:=kandra.campaign(); z uuid; a record; u uuid; addr text; pw text;
begin
 perform kandra.assert_dev(c);
 select id into strict z from auth.users where email='daniel@trottoar.net' and deleted_at is null;
 if exists(select from public.campaigns where (id=c or name='Revolutionen i Kandra')
     and (id<>c or created_by is distinct from z or name<>'Revolutionen i Kandra')) then
   raise exception 'Conflicting Kandra identity'; end if;
 insert into public.campaigns(id,name,created_by,description) values
 (c,'Revolutionen i Kandra',z,'DEV • En kurir från katakomberna bär bevis för att stadsvakten beslagtagit spannmålet. Följ sigillet från värdshuset till barrikaden.')
 on conflict(id) do nothing;
 insert into public.campaign_members(campaign_id,user_id,role) values(c,z,'gm') on conflict do nothing;
 for a in select * from (values ('sl','Kandras spelledare','gm'),('magiker','Mira','player'),
  ('tjuv','Nattvind','player'),('anka','Kvack','player')) v(key,label,role) loop
   u:=kandra.id('user-'||a.key); addr:='kandra-'||a.key||'@alea-crusaders.test';
   if not exists(select from auth.users where id=u and email=addr) then
     pw:=encode(extensions.gen_random_bytes(32),'hex');
     perform vault.create_secret(pw,'kandra-v1-'||a.key,'Permanent DEV test identity');
     insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
       raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,
       email_change,email_change_token_new,email_change_token_current,reauthentication_token)
     values('00000000-0000-0000-0000-000000000000',u,'authenticated','authenticated',addr,
       extensions.crypt(pw,extensions.gen_salt('bf',10)),now(),'{"provider":"email","providers":["email"]}',
       jsonb_build_object('display_name',a.label),now(),now(),'','','','','','');
     insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
     values(u::text,u,jsonb_build_object('sub',u,'email',addr,'email_verified',true,'phone_verified',false),'email',now(),now());
     update public.profiles set display_name=a.label where id=u;
   end if;
   if not exists(select from public.profiles where id=u and is_admin is false) or
      exists(select from public.campaign_members where user_id=u and campaign_id<>c) then
     raise exception 'Unexpected privileges on test identity'; end if;
   insert into public.campaign_members(campaign_id,user_id,role) values(c,u,a.role) on conflict do nothing;
 end loop;
end $setup$;
-- Resolve the canonical owner from Auth, never a client-editable field alone.
-- Only Kandra's established owner may change their *own* ordinary membership.
create or replace function public.kandra_set_perspective(p_campaign uuid,p_role text) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 perform kandra.assert_dev(p_campaign);
 if p_role is null or p_role not in ('gm','player') or not exists (
   select from auth.users a join public.campaigns c on c.created_by=a.id
   join public.profiles p on p.id=a.id
   where a.id=u and a.email='daniel@trottoar.net' and c.id=p_campaign and p.is_admin is false
 ) then raise insufficient_privilege; end if;
 update public.campaign_members set role=p_role where campaign_id=p_campaign and user_id=u;
 if not found then raise insufficient_privilege; end if;
 return p_role;
end $$;
revoke all on function public.kandra_set_perspective(uuid,text) from public,anon;
grant execute on function public.kandra_set_perspective(uuid,text) to authenticated;
commit;
