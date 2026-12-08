begin;
select kandra.assert_dev(kandra.campaign());
do $$
begin
 if not exists(select from public.campaigns where id=kandra.id('latency-campaign')
   and name='Kandra · tillfälligt synkprov' and created_by=kandra.id('user-sl'))
   or exists(select from public.campaign_members where campaign_id=kandra.id('latency-campaign')
   and user_id not in (kandra.id('user-sl'),kandra.id('user-magiker'),kandra.id('user-tjuv'),kandra.id('user-anka')))
 then raise exception 'Unexpected fixture ownership';end if;
 delete from public.combat_instances where id=kandra.id('latency-fight-v54') and campaign_id=kandra.id('latency-campaign');
 delete from public.campaigns where id=kandra.id('latency-campaign');
end $$;
commit;
