-- What kind of bed a truck has, and whether the driver says the cargo is insured. Nobody checks the insurance.
-- Null means the driver has not said. The names shown for each bed are in web/lib/types.ts and driver/src/lib/types.ts.
alter table public.drivers
  add column body text check (body in ('open', 'sided', 'tent', 'box', 'fridge')),
  add column insured boolean;

-- As before, with the two new answers. An app from before this change leaves them out.
drop function public.save_profile(text, text, text, text, text, text);
create function public.save_profile(
  p_name text, p_vehicle_type text, p_vehicle_model text, p_plate text,
  p_photo_path text, p_consent_version text, p_body text default null, p_insured boolean default null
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
  insert into public.drivers as d (id, name, phone, vehicle_type, vehicle_model, plate, photo_path, consent_version, body, insured)
  values (v_id, btrim(p_name), '+' || ltrim(v_phone, '+'), p_vehicle_type, btrim(coalesce(p_vehicle_model, '')),
          upper(regexp_replace(p_plate, '\s', '', 'g')), p_photo_path, p_consent_version, p_body, p_insured)
  on conflict (id) do update set
    name = excluded.name, phone = excluded.phone, vehicle_type = excluded.vehicle_type,
    vehicle_model = excluded.vehicle_model, plate = excluded.plate,
    photo_path = coalesce(excluded.photo_path, d.photo_path),
    consented_at = case when d.consent_version = excluded.consent_version then d.consented_at else now() end,
    consent_version = excluded.consent_version,
    body = excluded.body, insured = excluded.insured,
    approval = 'pending', status = 'off';
end;
$$;

drop function public.nearby_trucks(double precision, double precision, text);
create function public.nearby_trucks(p_lat double precision, p_lng double precision, p_type text default null)
returns table (id uuid, name text, vehicle_type text, vehicle_model text, body text, insured boolean, photo_path text,
               lat double precision, lng double precision, distance_m integer, rating numeric, ratings bigint)
language sql stable security definer set search_path = '' as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select d.id, d.name, d.vehicle_type, d.vehicle_model, d.body, d.insured, d.photo_path,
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

revoke execute on function
  public.save_profile(text, text, text, text, text, text, text, boolean),
  public.nearby_trucks(double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.save_profile(text, text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.nearby_trucks(double precision, double precision, text) to service_role;
