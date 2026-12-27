-- Orders: a customer leaves "from, to, what", drivers of that truck type nearby see it, and one of them takes it.
-- Taking an order is recorded as a call from that customer to that driver. So the driver answers "did you agree?"
-- as usual, and following the truck, ratings, income and statistics work the same for both ways to a job.

-- What one trip usually costs, in tugrik. Without prices, customers are told to agree the price with the driver.
alter table public.vehicle_types
  add column price_from integer check (price_from between 0 and 100000000),
  add column price_to integer check (price_to <= 100000000),
  add constraint vehicle_types_prices check ((price_from is null) = (price_to is null) and price_from <= price_to);
update public.vehicle_types set price_from = 100000, price_to = 150000 where code in ('porter', 'bongo');
update public.vehicle_types set price_from = 70000, price_to = 80000 where code = 'amjirgaa';

create table public.orders (
  id bigint generated always as identity primary key,
  caller_hash text not null, -- as in calls
  ip_hash text not null,
  created_at timestamptz not null default now(),
  closed_at timestamptz, -- cancelled, or replaced by a newer order
  vehicle_type text not null references public.vehicle_types (code) on update cascade,
  from_position extensions.geography (point, 4326) not null,
  from_label text not null default '' check (char_length(from_label) <= 160),
  to_position extensions.geography (point, 4326) not null,
  to_label text not null default '' check (char_length(to_label) <= 160),
  distance_m integer not null check (distance_m >= 0), -- roughly, by road
  price_from integer, -- the estimate the customer saw, helpers included
  price_to integer,
  helpers smallint not null default 0 check (helpers between 0 and 4), -- people who load and carry
  cargo text not null default '' check (char_length(cargo) <= 300),
  phone text not null check (phone ~ '^([0-9]{8})?$') -- emptied when the order is cancelled
);
create index orders_caller on public.orders (caller_hash, created_at);
create index orders_ip on public.orders (ip_hash, created_at);
create index orders_recent on public.orders (created_at) where closed_at is null;
alter table public.orders enable row level security; -- drivers reach orders only through the functions below
revoke all on public.orders from anon, authenticated;
grant all on public.orders to service_role;

alter table public.calls add column order_id bigint references public.orders (id) on delete set null;
create unique index calls_order on public.calls (order_id, driver_id) where order_id is not null;
grant select (order_id) on public.calls to authenticated;

-- How long an order waits for a driver, and how long a driver who took it has to call and agree.
create function public.order_lasts() returns interval language sql immutable set search_path = '' as $$ select interval '1 hour' $$;
create function public.order_hold() returns interval language sql immutable set search_path = '' as $$ select interval '15 minutes' $$;

-- Drivers near the pickup see an order first; after five minutes the whole city does.
create function public.order_reach(p_created timestamptz) returns integer
language sql stable set search_path = '' as $$
  select case when p_created > now() - interval '5 minutes' then 10000 else 50000 end;
$$;

-- Still waiting for a driver: not closed or too old, nobody agreed, and nobody is on the phone about it.
create function public.order_is_open(p_order public.orders) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_order.closed_at is null and p_order.created_at > now() - public.order_lasts()
     and not exists (select 1 from public.calls c where c.order_id = p_order.id
                        and (c.agreed or (c.answered_at is null and c.created_at > now() - public.order_hold())));
$$;

----------------------------------------------------------------------------------------------------
-- Website server
----------------------------------------------------------------------------------------------------

create function public.create_order(
  p_caller_hash text, p_ip_hash text, p_type text,
  p_from_lat double precision, p_from_lng double precision, p_from_label text,
  p_to_lat double precision, p_to_lng double precision, p_to_label text,
  p_distance_m integer, p_price_from integer, p_price_to integer, p_helpers integer, p_cargo text, p_phone text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_caller_hash, 0));
  if coalesce(p_phone, '') = '' then raise exception 'phone_required'; end if;
  if exists (select 1 from public.orders o where o.caller_hash = p_caller_hash and o.closed_at is null
                and (public.order_is_open(o) or exists (
                  select 1 from public.calls c where c.order_id = o.id and c.answered_at is null
                     and c.created_at > now() - public.order_hold())))
  then raise exception 'order_exists'; end if;
  if (select count(*) from public.orders o
       where o.caller_hash = p_caller_hash and o.created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.orders o
         where o.ip_hash = p_ip_hash and o.created_at > now() - interval '1 hour') >= 60
  then raise exception 'rate_limited'; end if;

  perform public.cancel_order(p_caller_hash); -- one that found no driver
  insert into public.orders (caller_hash, ip_hash, vehicle_type, from_position, from_label, to_position, to_label,
                             distance_m, price_from, price_to, helpers, cargo, phone)
  values (p_caller_hash, p_ip_hash, p_type,
          extensions.st_setsrid(extensions.st_makepoint(p_from_lng, p_from_lat), 4326)::extensions.geography,
          btrim(coalesce(p_from_label, '')),
          extensions.st_setsrid(extensions.st_makepoint(p_to_lng, p_to_lat), 4326)::extensions.geography,
          btrim(coalesce(p_to_label, '')),
          p_distance_m, p_price_from, p_price_to, p_helpers, btrim(coalesce(p_cargo, '')), p_phone);
end;
$$;

-- The customer's latest order until a driver agrees; from then on they follow the truck, see my_truck.
create function public.customer_order(p_caller_hash text)
returns table (id bigint, state text, created_at timestamptz, vehicle_type text, from_label text, to_label text,
               distance_m integer, price_from integer, price_to integer, helpers smallint, cargo text, drivers bigint,
               driver_name text, driver_phone text, driver_plate text, driver_model text, driver_photo_path text)
language sql stable security definer set search_path = '' as $$
  select o.id, case when d.id is not null then 'held' when public.order_is_open(o) then 'open' else 'expired' end,
         o.created_at, o.vehicle_type, o.from_label, o.to_label, o.distance_m, o.price_from, o.price_to, o.helpers, o.cargo,
         (select count(*) from public.drivers near join public.driver_locations l on l.driver_id = near.id
           where near.approval = 'approved' and near.status = 'free' and near.vehicle_type = o.vehicle_type
             and l.updated_at > now() - public.stale_after()
             and extensions.st_dwithin(l.position, o.from_position, public.order_reach(o.created_at))),
         d.name, d.phone, d.plate, d.vehicle_model, d.photo_path
    from public.orders o
    left join public.calls c on c.order_id = o.id and c.answered_at is null and c.created_at > now() - public.order_hold()
    left join public.drivers d on d.id = c.driver_id
   where o.caller_hash = p_caller_hash and o.closed_at is null and o.created_at > now() - interval '3 hours'
     and not exists (select 1 from public.calls a where a.order_id = o.id and a.agreed)
   order by o.created_at desc, c.created_at desc limit 1;
$$;

-- Until a driver has agreed. What the customer wrote is erased at once.
create function public.cancel_order(p_caller_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
begin
  for v_id in
    select o.id from public.orders o where o.caller_hash = p_caller_hash and o.closed_at is null for update
  loop
    if exists (select 1 from public.calls c where c.order_id = v_id and c.agreed) then continue; end if;
    update public.calls c set agreed = false, answered_at = now() where c.order_id = v_id and c.answered_at is null;
    update public.orders o set closed_at = now(), phone = '', cargo = '', from_label = '', to_label = '' where o.id = v_id;
  end loop;
end;
$$;

----------------------------------------------------------------------------------------------------
-- Driver app
----------------------------------------------------------------------------------------------------

-- Orders this driver could take now, nearest first. The customer's phone comes only with taking one.
create function public.open_orders()
returns table (id bigint, created_at timestamptz, from_label text, to_label text, away_m integer, distance_m integer,
               price_from integer, price_to integer, helpers smallint, cargo text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.created_at, o.from_label, o.to_label, extensions.st_distance(l.position, o.from_position)::integer,
         o.distance_m, o.price_from, o.price_to, o.helpers, o.cargo
    from public.drivers d
    join public.driver_locations l on l.driver_id = d.id
    join public.orders o on o.vehicle_type = d.vehicle_type
   where d.id = auth.uid() and d.approval = 'approved' and d.status = 'free'
     and l.updated_at > now() - public.stale_after()
     and o.closed_at is null and o.created_at > now() - public.order_lasts()
     and extensions.st_dwithin(l.position, o.from_position, public.order_reach(o.created_at))
     and public.order_is_open(o)
     and not exists (select 1 from public.calls c where c.order_id = o.id and c.driver_id = d.id)
   order by extensions.st_distance(l.position, o.from_position)
   limit 10;
$$;

create function public.take_order(p_order bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_driver public.drivers;
  v_order public.orders;
begin
  select * into v_driver from public.drivers where id = auth.uid() and approval = 'approved' for update;
  if not found then raise exception 'not_approved'; end if;
  if v_driver.status <> 'free' then raise exception 'not_free'; end if;
  if exists (select 1 from public.calls c where c.driver_id = v_driver.id and c.order_id is not null
                and c.answered_at is null and c.created_at > now() - public.order_hold())
  then raise exception 'finish_first'; end if;

  -- The lock makes two drivers who tap together take turns.
  select * into v_order from public.orders where id = p_order and vehicle_type = v_driver.vehicle_type for update;
  if not found then raise exception 'order_gone'; end if;
  -- Someone who took it earlier and never said how it went loses it.
  update public.calls c set agreed = false, answered_at = now()
   where c.order_id = p_order and c.answered_at is null and c.created_at <= now() - public.order_hold();
  if not public.order_is_open(v_order)
     or exists (select 1 from public.calls c where c.order_id = p_order and c.driver_id = v_driver.id)
  then raise exception 'order_gone'; end if;
  insert into public.calls (driver_id, caller_hash, ip_hash, order_id)
  values (v_driver.id, v_order.caller_hash, v_order.ip_hash, p_order);
end;
$$;

-- The order this driver took: first to call about, then, once agreed, to drive to until the job ends.
create function public.my_order()
returns table (call_id bigint, agreed boolean, phone text, from_label text, to_label text,
               from_lat double precision, from_lng double precision, to_lat double precision, to_lng double precision,
               distance_m integer, price_from integer, price_to integer, helpers smallint, cargo text)
language sql stable security definer set search_path = '' as $$
  select c.id, coalesce(c.agreed, false), o.phone, o.from_label, o.to_label,
         extensions.st_y(o.from_position::extensions.geometry), extensions.st_x(o.from_position::extensions.geometry),
         extensions.st_y(o.to_position::extensions.geometry), extensions.st_x(o.to_position::extensions.geometry),
         o.distance_m, o.price_from, o.price_to, o.helpers, o.cargo
    from public.calls c
    join public.orders o on o.id = c.order_id
    join public.drivers d on d.id = c.driver_id
   where c.driver_id = auth.uid() and d.approval = 'approved' and o.closed_at is null
     and (c.answered_at is null and c.created_at > now() - interval '3 hours'
          or c.agreed and d.status = 'busy' and c.answered_at > now() - interval '12 hours'
             and not exists (select 1 from public.calls later where later.driver_id = c.driver_id
                                and later.agreed and later.answered_at > c.answered_at)
             and not exists (select 1 from public.free_periods f
                              where f.driver_id = c.driver_id and f.started_at > c.answered_at))
   order by c.created_at desc limit 1;
$$;

-- Orders hold a phone number and addresses, so they go after 30 days. The calls stay for statistics.
create or replace function public.forget_callers() returns void
language sql security definer set search_path = '' as $$
  update public.calls set caller_hash = '', ip_hash = ''
   where created_at < now() - interval '30 days' and caller_hash <> '';
  update public.reports set caller_hash = ''
   where created_at < now() - interval '30 days' and caller_hash <> '';
  delete from public.orders where created_at < now() - interval '30 days';
$$;

revoke execute on function
  public.order_lasts(), public.order_hold(), public.order_reach(timestamptz), public.order_is_open(public.orders),
  public.create_order(text, text, text, double precision, double precision, text, double precision, double precision, text,
                      integer, integer, integer, integer, text, text),
  public.customer_order(text), public.cancel_order(text),
  public.open_orders(), public.take_order(bigint), public.my_order()
  from public, anon, authenticated;
grant execute on function public.open_orders(), public.take_order(bigint), public.my_order() to authenticated;
grant execute on function
  public.create_order(text, text, text, double precision, double precision, text, double precision, double precision, text,
                      integer, integer, integer, integer, text, text),
  public.customer_order(text), public.cancel_order(text)
  to service_role;
