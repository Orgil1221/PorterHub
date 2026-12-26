-- Functions called by the driver app (authenticated) and by the website's server (service_role).

-- A truck whose app has been silent this long is treated as offline everywhere.
create function public.stale_after() returns interval
language sql immutable set search_path = '' as $$ select interval '10 minutes' $$;

----------------------------------------------------------------------------------------------------
-- Driver app
----------------------------------------------------------------------------------------------------

create function public.close_free_period(p_driver uuid) returns void
language sql security definer set search_path = '' as $$
  -- If the app died while free, count only up to its last sign of life.
  update public.free_periods f
     set ended_at = greatest(f.started_at, least(now(), coalesce(
           (select l.updated_at + public.stale_after() from public.driver_locations l where l.driver_id = p_driver),
           f.started_at)))
   where f.driver_id = p_driver and f.ended_at is null;
$$;

-- Creates the profile, or edits it. Any edit goes back to the admin for approval.
create function public.save_profile(
  p_name text, p_vehicle_type text, p_vehicle_model text, p_plate text,
  p_photo_path text, p_consent_version text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := auth.uid();
  v_phone text;
begin
  select phone into v_phone from auth.users where id = v_id and phone_confirmed_at is not null;
  if coalesce(v_phone, '') = '' then raise exception 'phone_not_verified'; end if;
  if coalesce(btrim(p_consent_version), '') = '' then raise exception 'consent_required'; end if;
  if p_photo_path is not null and split_part(p_photo_path, '/', 1) <> v_id::text then
    raise exception 'bad_photo_path';
  end if;
  if exists (select 1 from public.drivers where id = v_id and approval = 'blocked') then
    raise exception 'blocked';
  end if;

  -- Editing takes the driver off duty until the change is approved.
  perform public.close_free_period(v_id);
  delete from public.driver_locations where driver_id = v_id;
  insert into public.drivers as d (id, name, phone, vehicle_type, vehicle_model, plate, photo_path, consent_version)
  values (v_id, btrim(p_name), '+' || ltrim(v_phone, '+'), p_vehicle_type, btrim(coalesce(p_vehicle_model, '')),
          upper(regexp_replace(p_plate, '\s', '', 'g')), p_photo_path, p_consent_version)
  on conflict (id) do update set
    name = excluded.name, phone = excluded.phone, vehicle_type = excluded.vehicle_type,
    vehicle_model = excluded.vehicle_model, plate = excluded.plate,
    photo_path = coalesce(excluded.photo_path, d.photo_path),
    consented_at = case when d.consent_version = excluded.consent_version then d.consented_at else now() end,
    consent_version = excluded.consent_version,
    approval = 'pending', status = 'off';
end;
$$;

create function public.set_status(p_status public.driver_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := auth.uid();
  v_old public.driver_status;
begin
  select status into v_old from public.drivers where id = v_id and approval = 'approved' for update;
  if not found then raise exception 'not_approved'; end if;
  if v_old = p_status then return; end if;

  if v_old = 'free' then perform public.close_free_period(v_id); end if;
  update public.drivers set status = p_status where id = v_id;
  if p_status = 'free' then insert into public.free_periods (driver_id) values (v_id); end if;
  -- An off-duty driver's position is not kept.
  if p_status = 'off' then delete from public.driver_locations where driver_id = v_id; end if;
end;
$$;

-- Returns the id of a recent call the driver has not answered "did you agree?" about, for a reminder.
create function public.update_location(p_lat double precision, p_lng double precision) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := auth.uid();
  v_status public.driver_status;
  v_last timestamptz;
begin
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then
    raise exception 'bad_position';
  end if;
  select status into v_status from public.drivers where id = v_id and approval = 'approved' for update;
  if not found then raise exception 'not_approved'; end if;
  if v_status = 'off' then return null; end if;

  select updated_at into v_last from public.driver_locations where driver_id = v_id;
  if v_status = 'free' and v_last < now() - public.stale_after() then
    perform public.close_free_period(v_id);
    insert into public.free_periods (driver_id) values (v_id);
  end if;

  insert into public.driver_locations (driver_id, position)
  values (v_id, extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography)
  on conflict (driver_id) do update set position = excluded.position, updated_at = now();

  -- A few minutes' wait lets the phone conversation finish first.
  return (select max(c.id) from public.calls c
           where c.driver_id = v_id and c.answered_at is null
             and c.created_at between now() - interval '3 hours' and now() - interval '3 minutes');
end;
$$;

-- Everyone on duty, for the driver's own map.
create function public.fleet()
returns table (id uuid, name text, vehicle_type text, status public.driver_status,
               lat double precision, lng double precision)
language sql stable security definer set search_path = '' as $$
  select d.id, d.name, d.vehicle_type, d.status,
         extensions.st_y(l.position::extensions.geometry), extensions.st_x(l.position::extensions.geometry)
    from public.drivers d join public.driver_locations l on l.driver_id = d.id
   where public.is_approved_driver()
     and d.approval = 'approved' and d.status <> 'off'
     and l.updated_at > now() - public.stale_after();
$$;

create function public.answer_call(p_call bigint, p_agreed boolean, p_price integer default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_agreed is null then raise exception 'answer_required'; end if;
  update public.calls
     set agreed = p_agreed, price = case when p_agreed then p_price end, answered_at = now()
   where id = p_call and driver_id = auth.uid() and answered_at is null;
  if not found then raise exception 'call_not_found'; end if;
  if p_agreed then perform public.set_status('busy'); end if;
end;
$$;

create function public.my_stats(p_days integer)
returns table (calls bigint, agreed bigint, free_minutes bigint, rating numeric, ratings bigint)
language sql stable security definer set search_path = '' as $$
  with since as (
    -- Whole days in Ulaanbaatar, today included.
    select (date_trunc('day', now() at time zone 'Asia/Ulaanbaatar')
            - make_interval(days => greatest(1, least(p_days, 366)) - 1)) at time zone 'Asia/Ulaanbaatar' as t
  )
  select
    (select count(*) from public.calls c, since where c.driver_id = auth.uid() and c.created_at >= since.t),
    (select count(*) from public.calls c, since where c.driver_id = auth.uid() and c.created_at >= since.t and c.agreed),
    (select coalesce(sum(greatest(0, extract(epoch from
              coalesce(f.ended_at, least(now(), coalesce(l.updated_at + public.stale_after(), f.started_at)))
              - greatest(f.started_at, since.t)))) / 60, 0)::bigint
       from since, public.free_periods f
       left join public.driver_locations l on l.driver_id = f.driver_id
      where f.driver_id = auth.uid() and coalesce(f.ended_at, now()) >= since.t),
    (select round(avg(c.rating), 1) from public.calls c where c.driver_id = auth.uid()),
    (select count(c.rating) from public.calls c where c.driver_id = auth.uid());
$$;

-- Removes the driver and, by cascade, everything recorded about them.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.drivers where id = auth.uid() and approval = 'blocked') then
    raise exception 'blocked'; -- otherwise a blocked driver could simply sign up again
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

----------------------------------------------------------------------------------------------------
-- Website server
----------------------------------------------------------------------------------------------------

-- Free trucks, nearest first. Phone and plate are left out on purpose: see reveal_phone.
create function public.nearby_trucks(p_lat double precision, p_lng double precision, p_type text default null)
returns table (id uuid, name text, vehicle_type text, vehicle_model text, photo_path text,
               lat double precision, lng double precision, distance_m integer, rating numeric, ratings bigint)
language sql stable security definer set search_path = '' as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select d.id, d.name, d.vehicle_type, d.vehicle_model, d.photo_path,
         extensions.st_y(l.position::extensions.geometry), extensions.st_x(l.position::extensions.geometry),
         extensions.st_distance(l.position, me.g)::integer, r.average, r.total
    from me, public.drivers d join public.driver_locations l on l.driver_id = d.id
    cross join lateral (
      select round(avg(c.rating), 1) as average, count(c.rating) as total
        from public.calls c where c.driver_id = d.id
    ) r
   where d.approval = 'approved' and d.status = 'free'
     and l.updated_at > now() - public.stale_after()
     and (p_type is null or d.vehicle_type = p_type)
     and extensions.st_dwithin(l.position, me.g, 50000)
   order by extensions.st_distance(l.position, me.g)
   limit 50;
$$;

-- The "Call" button: hands out one number, records the call, and limits how many one caller can collect.
create function public.reveal_phone(p_driver uuid, p_caller_hash text, p_ip_hash text)
returns table (phone text, plate text)
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  if not exists (
    select 1 from public.drivers d join public.driver_locations l on l.driver_id = d.id
     where d.id = p_driver and d.approval = 'approved' and d.status = 'free'
       and l.updated_at > now() - public.stale_after()
  ) then raise exception 'not_available'; end if;

  if not exists (
    select 1 from public.calls c where c.driver_id = p_driver and c.caller_hash = p_caller_hash
       and c.created_at > now() - interval '10 minutes'
  ) then
    if (select count(*) from public.calls c
         where c.caller_hash = p_caller_hash and c.created_at > now() - interval '1 hour') >= 20
      or (select count(*) from public.calls c
           where c.ip_hash = p_ip_hash and c.created_at > now() - interval '1 hour') >= 120
    then raise exception 'rate_limited'; end if;
    insert into public.calls (driver_id, caller_hash, ip_hash) values (p_driver, p_caller_hash, p_ip_hash);
  end if;

  return query select d.phone, d.plate from public.drivers d where d.id = p_driver;
end;
$$;

-- Complaints are accepted only from someone who called that driver.
create function public.report_driver(p_driver uuid, p_caller_hash text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_caller_hash, 0));
  if not exists (select 1 from public.calls c where c.driver_id = p_driver and c.caller_hash = p_caller_hash)
  then raise exception 'call_first'; end if;
  if (select count(*) from public.reports r
       where r.caller_hash = p_caller_hash and r.created_at > now() - interval '1 day') >= 5
  then raise exception 'rate_limited'; end if;
  insert into public.reports (driver_id, caller_hash, reason) values (p_driver, p_caller_hash, btrim(p_reason));
end;
$$;

-- The latest job this customer has not rated yet. Only jobs the driver confirmed can be rated.
create function public.job_to_rate(p_caller_hash text)
returns table (id bigint, name text, vehicle_type text)
language sql stable security definer set search_path = '' as $$
  select c.id, d.name, d.vehicle_type
    from public.calls c join public.drivers d on d.id = c.driver_id
   where c.caller_hash = p_caller_hash and c.agreed and c.rating is null
     and c.answered_at between now() - interval '7 days' and now() - interval '1 hour'
   order by c.answered_at desc limit 1;
$$;

create function public.rate_job(p_call bigint, p_caller_hash text, p_rating integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'bad_rating'; end if;
  update public.calls set rating = p_rating
   where id = p_call and caller_hash = p_caller_hash and agreed and rating is null;
  if not found then raise exception 'job_not_found'; end if;
end;
$$;

-- Approve, reject or block. Leaving 'approved' also takes the truck off the map.
create function public.set_approval(p_driver uuid, p_approval public.driver_approval) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_approval <> 'approved' then
    perform public.close_free_period(p_driver);
    delete from public.driver_locations where driver_id = p_driver;
    update public.drivers set approval = p_approval, status = 'off' where id = p_driver;
  else
    update public.drivers set approval = p_approval where id = p_driver;
  end if;
end;
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_approved_driver(), public.save_profile(text, text, text, text, text, text),
  public.set_status(public.driver_status), public.update_location(double precision, double precision),
  public.fleet(), public.answer_call(bigint, boolean, integer), public.my_stats(integer),
  public.delete_account()
  to authenticated;
grant execute on function
  public.nearby_trucks(double precision, double precision, text), public.reveal_phone(uuid, text, text),
  public.report_driver(uuid, text, text), public.job_to_rate(text), public.rate_job(bigint, text, integer),
  public.set_approval(uuid, public.driver_approval)
  to service_role;
