alter table public.members add column display_name text
  check (display_name is null or (display_name = btrim(display_name) and length(display_name) between 1 and 80));

create function public.set_display_name(p_name text) returns void
language sql security definer set search_path = '' as $$
  update public.members set display_name = nullif(btrim(p_name), '')
  where id = (select auth.uid()) and display_name is distinct from nullif(btrim(p_name), '');
$$;

create function public.report_authors() returns table (
  home uuid, month date, meter public.meter, member_id uuid, label text
) language sql stable security definer set search_path = '' as $$
  select distinct r.home, r.month, r.meter, m.id, coalesce(m.display_name, m.email)
  from public.events e
  join public.readings r on r.home = e.home and r.month::text = e.details->'after'->>'month'
    and r.meter::text = e.details->'after'->>'meter'
  join public.members m on m.id = e.actor
  where e.action in ('readings.INSERT','readings.UPDATE') and private.access(r.home);
$$;
revoke all on function public.report_authors(), public.set_display_name(text) from public, anon;
grant execute on function public.report_authors(), public.set_display_name(text) to authenticated;
