-- A short line about each truck type (load, bed size) for customers choosing one.
alter table public.vehicle_types add column description text not null default '' check (char_length(description) <= 80);

-- Keeps one phone from flooding the drivers' chat.
create function public.limit_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.messages m
       where m.driver_id = new.driver_id and m.created_at > now() - interval '1 minute') >= 10
  then raise exception 'slow_down'; end if;
  return new;
end;
$$;
revoke execute on function public.limit_messages() from public, anon, authenticated;
create index messages_driver on public.messages (driver_id, created_at);
create trigger messages_limit before insert on public.messages
  for each row execute function public.limit_messages();
