-- Campaign membership is live. DM endpoints and system recipients are account IDs.
create table public.messenger_threads (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns on delete cascade,
  kind text not null,
  first_user uuid, second_user uuid,
  unique nulls not distinct (campaign_id,kind,first_user,second_user),
  check ((kind='DM' and first_user is not null and second_user is not null and first_user<second_user)
      or (kind='GROUP' and first_user is null and second_user is null)
      or (kind='SYSTEM' and first_user is not null and second_user is null))
);
create table public.messenger_messages (
  seq bigint generated always as identity primary key,
  thread_id uuid not null references public.messenger_threads on delete cascade,
  sender_id uuid, request_id uuid, body text not null check(length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp(),
  title text, event_type text, event_ref text, icon_key text, destination text,
  check (destination is null or destination in ('trophy-room')),
  check ((sender_id is not null and request_id is not null and event_ref is null)
      or (sender_id is null and request_id is null and event_type is not null and event_ref is not null)),
  unique(thread_id,sender_id,request_id), unique(thread_id,event_type,event_ref)
);
create index messenger_history on public.messenger_messages(thread_id,seq);
create table public.messenger_receipts (
  msg bigint not null references public.messenger_messages on delete cascade,
  recipient uuid not null, delivered_at timestamptz, read_at timestamptz,
  primary key(msg,recipient), check (read_at is null or delivered_at is not null)
);
create index messenger_unread on public.messenger_receipts(recipient,msg) where read_at is null;
create index messenger_undelivered on public.messenger_receipts(recipient,msg) where delivered_at is null;
-- Realtime carries a personal revision number only. Payloads use the normal RLS path.
create table public.messenger_signals (
  campaign_id uuid not null references public.campaigns on delete cascade,
  user_id uuid not null, revision bigint not null default 1, primary key(campaign_id,user_id)
);
alter table public.messenger_threads enable row level security;
alter table public.messenger_messages enable row level security;
alter table public.messenger_receipts enable row level security;
alter table public.messenger_signals enable row level security;
create policy messenger_thread_read on public.messenger_threads for select to authenticated using
  (exists(select 1 from public.campaign_members c where c.campaign_id=messenger_threads.campaign_id and c.user_id=(select auth.uid()))
   and (kind='GROUP' or (select auth.uid()) in(first_user,second_user)));
create policy messenger_message_read on public.messenger_messages for select to authenticated using
  (exists(select 1 from public.messenger_threads t where t.id=thread_id));
create policy messenger_receipt_read on public.messenger_receipts for select to authenticated using
  (exists(select 1 from public.messenger_messages m where m.seq=msg and
    (m.sender_id=(select auth.uid()) or recipient=(select auth.uid()))));
create policy messenger_personal_signal on public.messenger_signals for select to authenticated using
  (user_id=(select auth.uid()) and exists(select 1 from public.campaign_members c where c.user_id=(select auth.uid()) and c.campaign_id=messenger_signals.campaign_id));
revoke all on public.messenger_threads,public.messenger_messages,public.messenger_receipts,public.messenger_signals from public,anon,authenticated;
grant select on public.messenger_threads,public.messenger_messages,public.messenger_receipts,public.messenger_signals to authenticated;
alter publication supabase_realtime add table public.messenger_signals;

-- All internal writes take the same lock for a conversation before allocating a message.
create function private.messenger_thread(c uuid,k text,a uuid,b uuid) returns uuid
language plpgsql set search_path='' as $$
declare t uuid;
begin
  insert into public.messenger_threads(campaign_id,kind,first_user,second_user) values(c,k,a,b)
  on conflict do nothing;
  select id into strict t from public.messenger_threads where campaign_id=c and kind=k and
    first_user is not distinct from a and second_user is not distinct from b for update;
  return t;
end $$;
create function private.messenger_signal(c uuid,users uuid[]) returns void
language sql set search_path='' as $$
  insert into public.messenger_signals(campaign_id,user_id)
  select distinct c,id from unnest(users) id where id is not null order by 1,2
  on conflict(campaign_id,user_id) do update set revision=public.messenger_signals.revision+1;
$$;
create function public.messenger_send(c uuid,peer uuid,body_text text,request uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); t uuid; n bigint; targets uuid[];
begin
  if me is null or not exists(select from public.campaign_members where campaign_id=c and user_id=me)
    or peer=me or (peer is not null and not exists(select from public.campaign_members where campaign_id=c and user_id=peer))
    then raise insufficient_privilege; end if;
  t:=private.messenger_thread(c,case when peer is null then 'GROUP' else 'DM' end,
    case when peer is not null then least(peer,me) end,case when peer is not null then greatest(peer,me) end);
  select seq into n from public.messenger_messages where thread_id=t and sender_id=me and request_id=request;
  if found then return n; end if;
  insert into public.messenger_messages(thread_id,sender_id,request_id,body) values(t,me,request,btrim(body_text)) returning seq into n;
  select array_agg(user_id) into targets from public.campaign_members where campaign_id=c and user_id<>me and (peer is null or user_id=peer);
  insert into public.messenger_receipts(msg,recipient) select n,id from unnest(targets) id;
  perform private.messenger_signal(c,array_append(targets,me));
  return n;
end $$;
create function public.messenger_ack(c uuid,ids bigint[],seen boolean) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); users uuid[]; stamp timestamptz:=clock_timestamp();
begin
  if me is null or not exists(select from public.campaign_members where campaign_id=c and user_id=me) then raise insufficient_privilege; end if;
  if cardinality(ids)>200 then raise exception 'För många kvitton'; end if;
  with changed as (
    update public.messenger_receipts r set delivered_at=coalesce(r.delivered_at,stamp),
      read_at=case when seen then coalesce(r.read_at,stamp) else r.read_at end
    from public.messenger_messages m join public.messenger_threads t on t.id=m.thread_id
    where r.msg=m.seq and t.campaign_id=c and r.recipient=me and r.msg=any(ids)
      and (r.delivered_at is null or (seen and r.read_at is null)) returning m.sender_id
  ) select array_agg(distinct sender_id) into users from changed;
  if users is not null then perform private.messenger_signal(c,array_append(users,me)); end if;
end $$;

-- Only trusted server integrations may create a system event. NULL recipients means all current members.
create function private.messenger_notify(c uuid, recipients uuid[], event_name text, ref text, heading text,
  content text, icon text default null, target text default null) returns integer
language plpgsql security definer set search_path='' as $$
declare u uuid; t uuid; n bigint; affected uuid[]:='{}';
begin
  for u in select user_id from public.campaign_members where campaign_id=c and
    (recipients is null or user_id=any(recipients)) order by user_id loop
    t:=private.messenger_thread(c,'SYSTEM',u,null);
    insert into public.messenger_messages(thread_id,title,body,event_type,event_ref,icon_key,destination)
    values(t,heading,content,event_name,ref,icon,target)
    on conflict(thread_id,event_type,event_ref) do nothing returning seq into n;
    if found then
      insert into public.messenger_receipts(msg,recipient) values(n,u);
      affected:=array_append(affected,u);
    end if;
  end loop;
  perform private.messenger_signal(c,affected);
  return cardinality(affected);
end $$;
create function private.messenger_honor_granted() returns trigger
language plpgsql security definer set search_path='' as $$
declare h record; ch record;
begin
  select name,description,category into h from public.honor_definitions where id=new.honor_id and category='award';
  if not found or new.revoked_at is not null then return new; end if;
  select campaign_id,owner_id into ch from public.characters where id=new.character_id;
  if ch.owner_id is not null then
    perform private.messenger_notify(ch.campaign_id,array[ch.owner_id],'honor-granted',new.id::text,h.name,
      left(concat_ws(' · ','Ny utmärkelse',nullif(h.description,'')),2000),'award','trophy-room');
  end if;
  return new;
end $$;
create trigger arcane_messenger_award after insert on public.honor_grants for each row execute function private.messenger_honor_granted();

-- Summary and history run as the caller. Rows, receipts and badge counts share the same RLS.
create view public.messenger_history_view with(security_invoker=true) as
select m.*, totals.recipients,totals.delivered,totals.seen,totals.unread
from public.messenger_messages m cross join lateral (
 select count(*) as recipients,count(delivered_at) as delivered,count(read_at) as seen,
   coalesce(bool_or(recipient=(select auth.uid()) and read_at is null),false) as unread
 from public.messenger_receipts r where r.msg=m.seq
) totals;
create function public.messenger_overview(c uuid) returns table (
 room uuid, kind text, peer uuid, unread bigint, first_unread bigint, latest bigint
) language sql stable security invoker set search_path='' as $$
 select t.id,t.kind,case when t.first_user=auth.uid() then t.second_user else t.first_user end,
   counts.n,counts.first_msg,(select max(seq) from public.messenger_messages where thread_id=t.id)
 from public.messenger_threads t cross join lateral (
   select count(*) n,min(r.msg) first_msg from public.messenger_receipts r
   join public.messenger_messages m on m.seq=r.msg where m.thread_id=t.id and r.recipient=auth.uid() and r.read_at is null
 ) counts where t.campaign_id=c
$$;
create function public.messenger_incoming(c uuid) returns table(seq bigint, body text)
language sql stable security invoker set search_path='' as $$
 select m.seq,m.body from public.messenger_receipts r join public.messenger_messages m on m.seq=r.msg
 join public.messenger_threads t on t.id=m.thread_id where t.campaign_id=c and r.recipient=auth.uid() and r.delivered_at is null
 order by r.msg limit 100
$$;
revoke all on public.messenger_history_view from public,anon,authenticated;
grant select on public.messenger_history_view to authenticated;
revoke all on function private.messenger_thread(uuid,text,uuid,uuid),private.messenger_signal(uuid,uuid[]),
 private.messenger_notify(uuid,uuid[],text,text,text,text,text,text), private.messenger_honor_granted() from public,anon,authenticated;
revoke all on function public.messenger_send(uuid,uuid,text,uuid),public.messenger_ack(uuid,bigint[],boolean),
 public.messenger_overview(uuid),public.messenger_incoming(uuid) from public,anon,authenticated;
grant execute on function public.messenger_send(uuid,uuid,text,uuid),public.messenger_ack(uuid,bigint[],boolean),
 public.messenger_overview(uuid),public.messenger_incoming(uuid) to authenticated;
grant execute on function private.messenger_notify(uuid,uuid[],text,text,text,text,text,text) to service_role;
