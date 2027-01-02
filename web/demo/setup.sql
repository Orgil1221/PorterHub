-- The parts of Supabase that the migrations rely on, reduced to what they use. For the local demo only.
create role anon;
create role authenticated;
create role service_role bypassrls;

create schema extensions;
create schema auth;
create schema storage;
create schema cron;
grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  phone text unique,
  phone_confirmed_at timestamptz
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;

create publication supabase_realtime;

-- Nightly jobs do not run in the demo.
create function cron.schedule(text, text, text) returns bigint language sql as $$ select 0::bigint $$;

alter table storage.objects add column created_at timestamptz default now();
