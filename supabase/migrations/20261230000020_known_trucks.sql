-- Drivers a customer called before or saved. The list itself lives in the customer's browser, not here;
-- this only says which of them can be called now.
-- One row for each that still exists: complete, as in nearby_trucks, while the truck is free, and otherwise
-- just the id. A driver missing from the answer is gone or blocked, and the browser forgets them.
create function public.known_trucks(p_ids uuid[], p_lat double precision, p_lng double precision)
returns table (id uuid, name text, vehicle_type text, vehicle_model text, body text, insured boolean, photo_path text,
               lat double precision, lng double precision, distance_m integer, rating numeric, ratings bigint)
language sql stable security definer set search_path = '' as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select d.id, f.name, f.vehicle_type, f.vehicle_model, f.body, f.insured, f.photo_path, f.lat, f.lng, f.distance_m, f.average, f.total
    from public.drivers d
    left join lateral (
      select d.name, d.vehicle_type, d.vehicle_model, d.body, d.insured, d.photo_path,
             extensions.st_y(l.position::extensions.geometry) as lat, extensions.st_x(l.position::extensions.geometry) as lng,
             extensions.st_distance(l.position, me.g)::integer as distance_m, r.average, r.total
        from me, public.driver_locations l
        cross join lateral (
          select round(avg(c.rating), 1) as average, count(c.rating) as total
            from public.calls c where c.driver_id = d.id
        ) r
       where l.driver_id = d.id and d.approval = 'approved' and d.status = 'free'
         and l.updated_at > now() - public.stale_after()
    ) f on true
   where d.id = any (p_ids[1:50]) and d.approval <> 'blocked';
$$;

revoke execute on function public.known_trucks(uuid[], double precision, double precision) from public, anon, authenticated;
grant execute on function public.known_trucks(uuid[], double precision, double precision) to service_role;
