-- TeeverHub: tables and access rules.
-- Customers never talk to the database directly: the website's server does, with the service role.
-- Drivers sign in with their phone number and reach only what is granted below.

create extension if not exists postgis with schema extensions;

create type public.driver_approval as enum ('pending', 'approved', 'rejected', 'blocked');
create type public.driver_status as enum ('off', 'free', 'busy');

-- Truck types are rows, not code: edit this table to rename, add or hide one.
create table public.vehicle_types (
  code text primary key check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  sort integer not null default 0,
  active boolean not null default true
);

create table public.drivers (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  phone text not null,
  vehicle_type text not null references public.vehicle_types (code) on update cascade,
  vehicle_model text not null default '' check (char_length(vehicle_model) <= 60),
  plate text not null check (char_length(plate) between 4 and 12),
  photo_path text,
  approval public.driver_approval not null default 'pending',
  status public.driver_status not null default 'off',
  -- Agreement to share location (Personal Data Protection Law, art. 8).
  consent_version text not null,
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index drivers_visible on public.drivers (vehicle_type) where approval = 'approved' and status = 'free';

-- Only the latest position is kept; there is no location history.
create table public.driver_locations (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  position extensions.geography (point, 4326) not null,
  updated_at timestamptz not null default now()
);
create index driver_locations_position on public.driver_locations using gist (position);

create table public.free_periods (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index free_periods_one_open on public.free_periods (driver_id) where ended_at is null;
create index free_periods_driver on public.free_periods (driver_id, started_at);

create table public.calls (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  caller_hash text not null, -- one browser
  ip_hash text not null,     -- its network; mobile carriers put many people behind one address
  created_at timestamptz not null default now(),
  agreed boolean,
  price integer check (price between 0 and 100000000),
  answered_at timestamptz,
  rating smallint check (rating between 1 and 5) -- from the customer, once the driver confirmed the job
);
create index calls_driver on public.calls (driver_id, created_at);
create index calls_caller on public.calls (caller_hash, created_at);
create index calls_ip on public.calls (ip_hash, created_at);

create table public.reports (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  caller_hash text not null,
  reason text not null check (char_length(reason) between 3 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_caller on public.reports (caller_hash, created_at);

create table public.messages (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index messages_recent on public.messages (created_at desc);

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

insert into public.vehicle_types (code, name, sort) values
  ('porter', 'Портер', 1),
  ('bongo', 'Бонго', 2),
  ('amjirgaa', 'Амжиргаа', 3);

alter table public.vehicle_types enable row level security;
alter table public.drivers enable row level security;
alter table public.driver_locations enable row level security;
alter table public.free_periods enable row level security;
alter table public.calls enable row level security;
alter table public.reports enable row level security;
alter table public.messages enable row level security;
alter table public.admins enable row level security;

-- Supabase grants everything on new public objects by default; start from nothing instead.
revoke all on all tables in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

create function public.is_approved_driver() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.drivers where id = auth.uid() and approval = 'approved'
  );
$$;

grant select on public.vehicle_types to authenticated;
create policy "drivers read truck types" on public.vehicle_types
  for select to authenticated using (true);

grant select on public.drivers to authenticated;
create policy "drivers read their own row" on public.drivers
  for select to authenticated using (id = (select auth.uid()));

-- Ratings and caller hashes stay hidden: a single rating would tell the driver who gave it.
grant select (id, driver_id, created_at, agreed, price, answered_at) on public.calls to authenticated;
create policy "drivers read their own calls" on public.calls
  for select to authenticated using (driver_id = (select auth.uid()));

grant select on public.messages to authenticated;
grant insert (driver_id, body) on public.messages to authenticated;
create policy "approved drivers read the chat" on public.messages
  for select to authenticated using ((select public.is_approved_driver()));
create policy "approved drivers write as themselves" on public.messages
  for insert to authenticated
  with check (driver_id = (select auth.uid()) and (select public.is_approved_driver()));

create function public.set_message_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select name into new.author_name from public.drivers where id = new.driver_id;
  new.body := btrim(new.body);
  return new;
end;
$$;
create trigger messages_author before insert on public.messages
  for each row execute function public.set_message_author();

alter publication supabase_realtime add table public.messages;
