do $$
declare u uuid; k text;
begin
 perform kandra.assert_dev(kandra.campaign());
 for n in 4..6 loop
   k:='probe'||n;u:=kandra.id('user-'||k);
   if not exists(select from auth.users where id=u and email='kandra-'||k||'@alea-crusaders.test')
      or not exists(select from public.campaign_members where user_id=u and campaign_id=kandra.id('latency-campaign') and role='player')
      or exists(select from public.campaign_members where user_id=u and campaign_id<>kandra.id('latency-campaign'))
      or not exists(select from public.profiles where id=u and is_admin is false)
   then raise exception 'Unexpected test identity';end if;
   delete from public.campaign_members where user_id=u and campaign_id=kandra.id('latency-campaign');
   delete from auth.users where id=u;
   delete from vault.secrets where name='kandra-v1-'||k;
 end loop;
end $$;
