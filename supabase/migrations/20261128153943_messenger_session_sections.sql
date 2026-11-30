-- Old letters predate server-side capture. A user-entered session date cannot
-- establish which meeting was open when those letters were originally sent.
alter table public.messenger_messages
  add column period text not null default 'legacy',
  add column period_session uuid references public.game_sessions(id) deferrable initially deferred,
  add constraint messenger_period_shape check (
    (period in ('legacy','before') and period_session is null) or
    (period in ('meeting','after') and period_session is not null)
  );
create index messenger_section_history on public.messenger_messages(thread_id,period,period_session,seq);

create function private.messenger_stamp_period() returns trigger
language plpgsql set search_path='' as $$
declare meeting record;
begin
  -- One snapshot for the entire decision, including the no-open-meeting case.
  select s.id,s.status into meeting from public.messenger_threads t
  join public.game_sessions s on s.campaign_id=t.campaign_id where t.id=new.thread_id
  order by (s.status in ('active','paused')) desc,s.started_at desc,s.id desc limit 1;
  new.period_session:=meeting.id;
  new.period:=case when meeting.id is null then 'before' when meeting.status='closed' then 'after' else 'meeting' end;
  return new;
end $$;
create trigger messenger_capture_period before insert on public.messenger_messages
for each row execute function private.messenger_stamp_period();

-- A session transition can rename an existing interval without any new letters.
-- Wake the already established personal subscriptions; do not publish session or message data.
create function private.messenger_session_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.messenger_signal(new.campaign_id,array(
    select m.user_id from public.campaign_members m where m.campaign_id=new.campaign_id
  ));
  return new;
end $$;
create trigger messenger_meeting_opened after insert on public.game_sessions
for each row execute function private.messenger_session_changed();
create trigger messenger_meeting_changed after update of status,title,session_date,started_at on public.game_sessions
for each row when ((old.status,old.title,old.session_date,old.started_at) is distinct from
                   (new.status,new.title,new.session_date,new.started_at))
execute function private.messenger_session_changed();
revoke all on function private.messenger_stamp_period(),private.messenger_session_changed() from public,anon,authenticated;

create view public.messenger_session_labels with(security_invoker=true) as
select s.id,s.campaign_id,s.title,s.session_date,row_number() over chronology as meeting_number,
       lead(s.id) over chronology is not null as has_next
from public.game_sessions s where exists (
  select 1 from public.campaign_members cm where cm.campaign_id=s.campaign_id and cm.user_id=(select auth.uid())
) window chronology as (partition by s.campaign_id order by s.started_at,s.id);

-- Append columns to keep V1.0 clients and column grants compatible.
create or replace view public.messenger_history_view with(security_invoker=true) as
select m.seq,m.thread_id,m.sender_id,m.request_id,m.body,m.created_at,m.title,m.event_type,m.event_ref,m.icon_key,m.destination,
       totals.recipients,totals.delivered,totals.seen,totals.unread,
       m.period,m.period_session,s.meeting_number,s.title as meeting_title,s.session_date,s.has_next
from public.messenger_messages m
left join public.messenger_session_labels s on s.id=m.period_session
cross join lateral (
 select count(*) as recipients,count(delivered_at) as delivered,count(read_at) as seen,
        coalesce(bool_or(recipient=(select auth.uid()) and read_at is null),false) as unread
 from public.messenger_receipts r where r.msg=m.seq
) totals;

create function public.messenger_sections(c uuid,page_offset integer default 0,page_limit integer default 35)
returns table(room uuid,kind text,peer uuid,period text,period_session uuid,meeting_number bigint,
              meeting_title text,session_date date,has_next boolean,first_seq bigint,first_unread bigint,
              unread bigint,letters bigint,last_seq bigint,last_time timestamptz,preview text)
language sql stable security invoker set search_path='' as $$
 with grouped as (
   select t.id,t.kind,t.first_user,t.second_user,m.period,m.period_session,min(m.seq) as first_seq,
          min(r.msg) as first_unread,count(r.msg) as unread,count(*) as letters,max(m.seq) as last_seq
   from public.messenger_threads t join public.messenger_messages m on m.thread_id=t.id
   -- At most one personal receipt per message. Keep this a keyed lookup even
   -- immediately after migration, before the new columns have planner statistics.
   left join lateral (
     select receipt.msg from public.messenger_receipts receipt
     where receipt.msg=m.seq and receipt.recipient=(select auth.uid()) and receipt.read_at is null
     limit 1
   ) r on true
   where t.campaign_id=c group by t.id,m.period,m.period_session
 )
 select g.id,g.kind,case when g.first_user=(select auth.uid()) then g.second_user else g.first_user end,
        g.period,g.period_session,s.meeting_number,s.title,s.session_date,s.has_next,
        g.first_seq,g.first_unread,g.unread,g.letters,g.last_seq,m.created_at,left(coalesce(nullif(m.title,''),m.body),160)
 from grouped g join public.messenger_messages m on m.seq=g.last_seq
 left join public.messenger_session_labels s on s.campaign_id=c and s.id=g.period_session
 order by coalesce(s.meeting_number,0) desc,
          case g.period when 'after' then 3 when 'meeting' then 2 when 'before' then 1 else 0 end desc,
          m.created_at desc,g.last_seq desc
 limit least(100,greatest(1,page_limit)) offset greatest(0,page_offset)
$$;
revoke all on public.messenger_session_labels from public,anon,authenticated;
grant select on public.messenger_session_labels to authenticated;
revoke all on function public.messenger_sections(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.messenger_sections(uuid,integer,integer) to authenticated;
