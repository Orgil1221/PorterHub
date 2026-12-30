-- Closes gaps found while reviewing the orders: numbers handed out too freely, and orders stuck or lost.

-- Only an order the driver can see can be taken, and only so many a day. Otherwise one approved driver could go
-- through the order numbers one by one and collect every customer's phone.
create or replace function public.take_order(p_order bigint) returns void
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
  if (select count(*) from public.calls c where c.driver_id = v_driver.id and c.order_id is not null
         and c.created_at > now() - interval '1 day') >= 30
  then raise exception 'too_many_orders'; end if;

  -- The lock makes two drivers who tap together take turns.
  select * into v_order from public.orders where id = p_order and vehicle_type = v_driver.vehicle_type for update;
  if not found or not exists (
    select 1 from public.driver_locations l
     where l.driver_id = v_driver.id and l.updated_at > now() - public.stale_after()
       and extensions.st_dwithin(l.position, v_order.from_position, public.order_reach(v_order.created_at))
  ) then raise exception 'order_gone'; end if;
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

-- Waits for a cancellation that is under way, so that a customer cannot cancel in the same moment the driver agrees:
-- the driver would be on a job whose address and phone are gone. Locks in the same order as take_order.
create or replace function public.answer_call(p_call bigint, p_agreed boolean, p_price integer default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_agreed is null then raise exception 'answer_required'; end if;
  perform 1 from public.drivers d where d.id = auth.uid() for update;
  perform 1 from public.orders o
    where o.id = (select c.order_id from public.calls c where c.id = p_call and c.driver_id = auth.uid()) for update;
  update public.calls
     set agreed = p_agreed, price = case when p_agreed then p_price end, answered_at = now()
   where id = p_call and driver_id = auth.uid() and answered_at is null;
  if not found then raise exception 'call_not_found'; end if;
  if p_agreed then perform public.set_status('busy'); end if;
end;
$$;

-- A driver who is blocked, or edits their profile, gives back the order they were about to call about.
-- It waited out the quarter of an hour before, with the customer expecting a call.
create function public.release_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.calls set agreed = false, answered_at = now()
   where driver_id = new.id and order_id is not null and answered_at is null;
  return new;
end;
$$;
create trigger drivers_release_order after update of approval on public.drivers
  for each row when (old.approval = 'approved' and new.approval <> 'approved') execute function public.release_order();

-- Orders need no account, so anyone can type someone else's number. This keeps drivers from being sent to call it
-- again and again.
create index orders_phone on public.orders (phone, created_at) where phone <> '';
create function public.limit_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.phone, 1));
  if (select count(*) from public.orders o
       where o.phone = new.phone and o.created_at > now() - interval '1 hour') >= 3
  then raise exception 'rate_limited'; end if;
  return new;
end;
$$;
create trigger orders_limit before insert on public.orders
  for each row when (new.phone <> '') execute function public.limit_orders();

revoke execute on function public.release_order(), public.limit_orders() from public, anon, authenticated;
