-- Dated cargo ads for trips between Ulaanbaatar and the countryside. A customer signs in with their phone number and
-- posts one; approved drivers read them in the app and call. The website shows the ads to everyone without the number.

create table public.cargo_ads (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  phone text not null, -- the verified number of the account
  from_place text not null check (char_length(from_place) between 2 and 40), -- Ulaanbaatar or a province
  from_detail text not null default '' check (char_length(from_detail) <= 80),
  to_place text not null check (char_length(to_place) between 2 and 40),
  to_detail text not null default '' check (char_length(to_detail) <= 80),
  load_date date not null,
  cargo text not null check (char_length(cargo) between 3 and 300),
  vehicle_type text references public.vehicle_types (code) on update cascade on delete set null, -- null: any truck
  price integer check (price between 1000 and 100000000),                    -- null: to be agreed
  created_at timestamptz not null default now(),
  closed_at timestamptz,  -- by the customer
  removed_at timestamptz  -- by an admin
);
create index cargo_ads_open on public.cargo_ads (load_date) where closed_at is null and removed_at is null;
create index cargo_ads_user on public.cargo_ads (user_id, created_at);

-- Which drivers asked for the number, so that the customer sees that the ad works.
create table public.cargo_ad_calls (
  ad_id bigint not null references public.cargo_ads (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ad_id, driver_id)
);
create index cargo_ad_calls_driver on public.cargo_ad_calls (driver_id, created_at);

create table public.cargo_ad_reports (
  ad_id bigint not null references public.cargo_ads (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ad_id, driver_id)
);

-- No policies: everything goes through the functions below.
alter table public.cargo_ads enable row level security;
alter table public.cargo_ad_calls enable row level security;
alter table public.cargo_ad_reports enable row level security;
revoke all on public.cargo_ads, public.cargo_ad_calls, public.cargo_ad_reports from anon, authenticated;
grant all on public.cargo_ads, public.cargo_ad_calls, public.cargo_ad_reports to service_role;

create function public.today_ub() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Ulaanbaatar')::date $$;

-- An ad stays up through its loading day.
create function public.is_open(a public.cargo_ads) returns boolean
language sql stable set search_path = '' as $$
  select a.closed_at is null and a.removed_at is null and a.load_date >= public.today_ub()
$$;

----------------------------------------------------------------------------------------------------
-- Driver app
----------------------------------------------------------------------------------------------------

-- The number comes only with ads this driver already called about.
create function public.open_ads()
returns table (id bigint, name text, from_place text, from_detail text, to_place text, to_detail text, load_date date,
               cargo text, vehicle_type text, price integer, created_at timestamptz, phone text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, a.from_place, a.from_detail, a.to_place, a.to_detail, a.load_date,
         a.cargo, a.vehicle_type, a.price, a.created_at, case when c.ad_id is not null then a.phone end
    from public.cargo_ads a
    left join public.cargo_ad_calls c on c.ad_id = a.id and c.driver_id = auth.uid()
   where public.is_approved_driver() and public.is_open(a)
   order by a.load_date, a.id desc
   limit 300;
$$;

create function public.call_ad(p_ad bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text;
begin
  if not public.is_approved_driver() then raise exception 'not_approved'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  select a.phone into v_phone from public.cargo_ads a where a.id = p_ad and public.is_open(a);
  if not found then raise exception 'ad_closed'; end if;
  if not exists (select 1 from public.cargo_ad_calls c where c.ad_id = p_ad and c.driver_id = auth.uid()) then
    if (select count(*) from public.cargo_ad_calls c
         where c.driver_id = auth.uid() and c.created_at > now() - interval '1 day') >= 40
    then raise exception 'too_many_ads'; end if;
    insert into public.cargo_ad_calls (ad_id, driver_id) values (p_ad, auth.uid());
  end if;
  return v_phone;
end;
$$;

create function public.report_ad(p_ad bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved_driver() then raise exception 'not_approved'; end if;
  insert into public.cargo_ad_reports (ad_id, driver_id)
  select a.id, auth.uid() from public.cargo_ads a where a.id = p_ad and public.is_open(a)
  on conflict do nothing;
end;
$$;

----------------------------------------------------------------------------------------------------
-- Website server
----------------------------------------------------------------------------------------------------

create function public.post_ad(
  p_user uuid, p_name text, p_from_place text, p_from_detail text, p_to_place text, p_to_detail text,
  p_load_date date, p_cargo text, p_vehicle_type text, p_price integer
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text;
  v_id bigint;
begin
  select phone into v_phone from auth.users where id = p_user and phone_confirmed_at is not null;
  if coalesce(v_phone, '') = '' then raise exception 'phone_not_verified'; end if;
  if p_load_date is null or p_load_date not between public.today_ub() and public.today_ub() + 90 then
    raise exception 'bad_date';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from public.cargo_ads a where a.user_id = p_user and public.is_open(a)) >= 5
    or (select count(*) from public.cargo_ads a
         where a.user_id = p_user and a.created_at > now() - interval '1 day') >= 10
  then raise exception 'too_many_ads'; end if;

  insert into public.cargo_ads (user_id, name, phone, from_place, from_detail, to_place, to_detail,
                                load_date, cargo, vehicle_type, price)
  values (p_user, btrim(p_name), '+' || ltrim(v_phone, '+'), p_from_place, btrim(p_from_detail), p_to_place,
          btrim(p_to_detail), p_load_date, btrim(p_cargo), p_vehicle_type, p_price)
  returning id into v_id;
  return v_id;
end;
$$;

-- For everyone, so neither the name nor the number.
create function public.public_ads()
returns table (id bigint, from_place text, from_detail text, to_place text, to_detail text, load_date date,
               cargo text, vehicle_type text, price integer)
language sql stable security definer set search_path = '' as $$
  select a.id, a.from_place, a.from_detail, a.to_place, a.to_detail, a.load_date, a.cargo, a.vehicle_type, a.price
    from public.cargo_ads a where public.is_open(a)
   order by a.load_date, a.id desc limit 100;
$$;

create function public.my_ads(p_user uuid)
returns table (id bigint, from_place text, from_detail text, to_place text, to_detail text, load_date date,
               cargo text, vehicle_type text, price integer, state text, calls bigint)
language sql stable security definer set search_path = '' as $$
  select a.id, a.from_place, a.from_detail, a.to_place, a.to_detail, a.load_date, a.cargo, a.vehicle_type, a.price,
         case when a.removed_at is not null then 'removed' when a.closed_at is not null then 'closed'
              when a.load_date < public.today_ub() then 'past' else 'open' end,
         (select count(*) from public.cargo_ad_calls c where c.ad_id = a.id)
    from public.cargo_ads a where a.user_id = p_user
   order by public.is_open(a) desc, a.id desc limit 20;
$$;

create function public.close_ad(p_user uuid, p_ad bigint) returns void
language sql security definer set search_path = '' as $$
  update public.cargo_ads set closed_at = now() where id = p_ad and user_id = p_user and closed_at is null;
$$;

create function public.admin_ads()
returns table (id bigint, name text, phone text, from_place text, from_detail text, to_place text, to_detail text,
               load_date date, cargo text, vehicle_type text, price integer, created_at timestamptz,
               calls bigint, reports bigint)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, a.phone, a.from_place, a.from_detail, a.to_place, a.to_detail, a.load_date, a.cargo,
         a.vehicle_type, a.price, a.created_at,
         (select count(*) from public.cargo_ad_calls c where c.ad_id = a.id),
         (select count(*) from public.cargo_ad_reports r where r.ad_id = a.id) as reports
    from public.cargo_ads a where public.is_open(a)
   order by reports desc, a.id desc limit 300;
$$;

create function public.remove_ad(p_ad bigint) returns void
language sql security definer set search_path = '' as $$
  update public.cargo_ads set removed_at = now() where id = p_ad and removed_at is null;
$$;

-- Names, numbers and addresses are not kept once the trip is long past.
create function public.forget_ads() returns void
language sql security definer set search_path = '' as $$
  delete from public.cargo_ads where load_date < public.today_ub() - 30;
$$;
select cron.schedule('forget-ads', '30 19 * * *', 'select public.forget_ads()'); -- 03:30 in Ulaanbaatar

revoke execute on function
  public.today_ub(), public.is_open(public.cargo_ads), public.open_ads(), public.call_ad(bigint), public.report_ad(bigint),
  public.post_ad(uuid, text, text, text, text, text, date, text, text, integer), public.public_ads(), public.my_ads(uuid),
  public.close_ad(uuid, bigint), public.admin_ads(), public.remove_ad(bigint), public.forget_ads()
  from public, anon, authenticated;
grant execute on function public.open_ads(), public.call_ad(bigint), public.report_ad(bigint) to authenticated;
grant execute on function
  public.post_ad(uuid, text, text, text, text, text, date, text, text, integer), public.public_ads(), public.my_ads(uuid),
  public.close_ad(uuid, bigint), public.admin_ads(), public.remove_ad(bigint)
  to service_role;
