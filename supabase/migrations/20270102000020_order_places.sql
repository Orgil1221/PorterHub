-- The driver app shows on its map where a waiting order starts and ends. Only roughly: the places are rounded to about
-- a hundred metres, and the distance to the pickup likewise, so that the exact spot, like the phone, comes only with
-- taking the order (my_order).
drop function public.open_orders(); -- a function's columns cannot be changed in place
create function public.open_orders()
returns table (id bigint, created_at timestamptz, from_label text, to_label text, away_m integer, distance_m integer,
               price_from integer, price_to integer, helpers smallint, cargo text,
               from_lat double precision, from_lng double precision, to_lat double precision, to_lng double precision)
language sql stable security definer set search_path = '' as $$
  select o.id, o.created_at, o.from_label, o.to_label,
         round(extensions.st_distance(l.position, o.from_position)::numeric, -2)::integer,
         o.distance_m, o.price_from, o.price_to, o.helpers, o.cargo,
         round(extensions.st_y(o.from_position::extensions.geometry)::numeric, 3)::double precision,
         round(extensions.st_x(o.from_position::extensions.geometry)::numeric, 3)::double precision,
         round(extensions.st_y(o.to_position::extensions.geometry)::numeric, 3)::double precision,
         round(extensions.st_x(o.to_position::extensions.geometry)::numeric, 3)::double precision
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
revoke execute on function public.open_orders() from public, anon, authenticated;
grant execute on function public.open_orders() to authenticated;
