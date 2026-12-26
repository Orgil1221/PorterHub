-- One row per day (Ulaanbaatar time), oldest first, for the driver's own statistics.
create function public.my_days(p_days integer)
returns table (day date, calls bigint, agreed bigint, income bigint)
language sql stable security definer set search_path = '' as $$
  with days as (
    select ((now() at time zone 'Asia/Ulaanbaatar')::date - n) as day
      from generate_series(0, greatest(1, least(p_days, 366)) - 1) n
  )
  select days.day, count(c.id), count(c.id) filter (where c.agreed),
         coalesce(sum(c.price) filter (where c.agreed), 0)::bigint
    from days left join public.calls c
      on c.driver_id = auth.uid() and (c.created_at at time zone 'Asia/Ulaanbaatar')::date = days.day
   group by days.day order by days.day;
$$;
revoke execute on function public.my_days(integer) from public, anon, authenticated;
grant execute on function public.my_days(integer) to authenticated;
