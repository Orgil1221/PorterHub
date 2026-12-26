-- Chat moderation (Google Play requires a way to report messages) and numbers for the admin page.

create table public.message_reports (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.messages (id) on delete cascade,
  reporter_id uuid not null references public.drivers (id) on delete cascade,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (message_id, reporter_id)
);
alter table public.message_reports enable row level security;
revoke all on public.message_reports from anon, authenticated;
grant all on public.message_reports to service_role;

create function public.report_message(p_message bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved_driver() then raise exception 'not_approved'; end if;
  insert into public.message_reports (message_id, reporter_id)
  select m.id, auth.uid() from public.messages m where m.id = p_message
  on conflict (message_id, reporter_id) do nothing;
end;
$$;

create function public.reported_messages()
returns table (id bigint, body text, created_at timestamptz, reports bigint,
               driver_id uuid, name text, phone text, plate text, approval public.driver_approval)
language sql stable security definer set search_path = '' as $$
  select m.id, m.body, m.created_at, count(*), d.id, d.name, d.phone, d.plate, d.approval
    from public.message_reports r
    join public.messages m on m.id = r.message_id
    join public.drivers d on d.id = m.driver_id
   where r.resolved_at is null
   group by m.id, d.id
   order by count(*) desc, m.id desc
   limit 200;
$$;

create function public.admin_summary()
returns table (pending bigint, approved bigint, free_now bigint, busy_now bigint,
               calls_today bigint, agreed_today bigint, calls_week bigint, agreed_week bigint)
language sql stable security definer set search_path = '' as $$
  with today as (
    select date_trunc('day', now() at time zone 'Asia/Ulaanbaatar') at time zone 'Asia/Ulaanbaatar' as t
  ), d as (
    select count(*) filter (where d.approval = 'pending') as pending,
           count(*) filter (where d.approval = 'approved') as approved,
           count(*) filter (where d.status = 'free' and l.updated_at > now() - public.stale_after()) as free_now,
           count(*) filter (where d.status = 'busy' and l.updated_at > now() - public.stale_after()) as busy_now
      from public.drivers d left join public.driver_locations l on l.driver_id = d.id
  ), c as (
    select count(*) filter (where c.created_at >= today.t) as calls_today,
           count(*) filter (where c.created_at >= today.t and c.agreed) as agreed_today,
           count(*) as calls_week,
           count(*) filter (where c.agreed) as agreed_week
      from public.calls c, today where c.created_at >= today.t - interval '6 days'
  )
  select * from d, c;
$$;

revoke execute on function public.report_message(bigint), public.reported_messages(), public.admin_summary()
  from public, anon, authenticated;
grant execute on function public.report_message(bigint) to authenticated;
grant execute on function public.reported_messages(), public.admin_summary() to service_role;
