-- Ties the three apps together: the customer follows the truck they agreed with, the driver sees why a
-- registration was turned down, and the admin page shows what is waiting.

alter table public.drivers add column review_note text check (char_length(review_note) <= 300);

drop function public.set_approval(uuid, public.driver_approval);
create function public.set_approval(p_driver uuid, p_approval public.driver_approval, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_approval <> 'approved' then
    perform public.close_free_period(p_driver);
    delete from public.driver_locations where driver_id = p_driver;
    update public.drivers set status = 'off' where id = p_driver;
  end if;
  update public.drivers set approval = p_approval, review_note = nullif(btrim(p_note), '') where id = p_driver;
end;
$$;

-- The truck this customer agreed with, while it is still on that job: until the driver changes status,
-- agrees with someone else, or three hours pass.
create function public.my_truck(p_lat double precision, p_lng double precision, p_caller_hash text)
returns table (id uuid, name text, phone text, plate text, vehicle_type text, vehicle_model text, photo_path text,
               lat double precision, lng double precision, distance_m integer)
language sql stable security definer set search_path = '' as $$
  select d.id, d.name, d.phone, d.plate, d.vehicle_type, d.vehicle_model, d.photo_path,
         extensions.st_y(l.position::extensions.geometry), extensions.st_x(l.position::extensions.geometry),
         extensions.st_distance(l.position,
           extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography)::integer
    from public.calls c
    join public.drivers d on d.id = c.driver_id
    join public.driver_locations l on l.driver_id = d.id
   where c.caller_hash = p_caller_hash and c.agreed and c.answered_at > now() - interval '3 hours'
     and d.approval = 'approved' and d.status = 'busy'
     and l.updated_at > now() - public.stale_after()
     and not exists (select 1 from public.calls later
                      where later.driver_id = c.driver_id and later.agreed and later.answered_at > c.answered_at)
     and not exists (select 1 from public.free_periods f
                      where f.driver_id = c.driver_id and f.started_at > c.answered_at)
   order by c.answered_at desc limit 1;
$$;

drop function public.admin_summary();
create function public.admin_summary()
returns table (pending bigint, approved bigint, free_now bigint, busy_now bigint,
               calls_today bigint, agreed_today bigint, calls_week bigint, agreed_week bigint,
               reports bigint, messages bigint)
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
  select d.*, c.*,
         (select count(*) from public.reports r where r.resolved_at is null),
         (select count(distinct r.message_id) from public.message_reports r where r.resolved_at is null)
    from d, c;
$$;

revoke execute on function
  public.set_approval(uuid, public.driver_approval, text),
  public.my_truck(double precision, double precision, text), public.admin_summary()
  from public, anon, authenticated;
grant execute on function
  public.set_approval(uuid, public.driver_approval, text),
  public.my_truck(double precision, double precision, text), public.admin_summary()
  to service_role;
