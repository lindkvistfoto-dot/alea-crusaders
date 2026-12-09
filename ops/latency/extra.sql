do $setup$
declare c uuid:=kandra.id('latency-campaign'); a record; u uuid; addr text; pw text;
begin
 perform kandra.assert_dev(kandra.campaign());
 for a in select 'probe'||n as key,'Synkprov '||n as label,'player' as role from generate_series(4,6) n loop
   u:=kandra.id('user-'||a.key); addr:='kandra-'||a.key||'@alea-crusaders.test';
   if exists(select from auth.users where id=u or email=addr) then raise exception 'Fixture collision'; else
     pw:=encode(extensions.gen_random_bytes(32),'hex');
     perform vault.create_secret(pw,'kandra-v1-'||a.key,'Temporary DEV latency identity');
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
