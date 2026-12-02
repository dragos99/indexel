create or replace function private.queue_report_confirmations() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  expected public.meter[];
begin
  -- Two different meters may be inserted by separate transactions at the same time.
  perform pg_advisory_xact_lock(hashtext(new.home::text), new.month - date '2000-01-01');
  if exists (select from private.report_confirmations q where q.home_id = new.home and q.report_month = new.month) then
    return new;
  end if;
  select s.meters into expected from public.meter_sets s
    where s.home = new.home and s.since <= new.month order by s.since desc limit 1;
  if expected is null or not (new.meter = any(expected)) or exists (
    select from unnest(expected) as required(meter)
    where not exists (
      select from public.readings r
      where r.home = new.home and r.month = new.month and r.meter = required.meter
    )
  ) then
    return new;
  end if;

  insert into private.report_confirmations (home_id, report_month, member_id, recipient_email, home_address)
  select h.id, new.month, m.id, m.email, h.address
  from public.homes h cross join public.members m
  where h.id = new.home and m.active and m.reminders and (m.role = 'admin' or (m.role = 'tenant' and m.home = h.id))
  on conflict do nothing;
  return new;
end $$;

create or replace function public.claim_report_confirmations(p_home uuid default null, p_month date default null)
returns table (home_id uuid, report_month date, member_id uuid, recipient_email text, home_address text)
language sql security definer set search_path = '' as $$
  with due as materialized (
    select q.home_id, q.report_month, q.member_id,
      (m.active and m.reminders and m.email = q.recipient_email and
        (m.role = 'admin' or (m.role = 'tenant' and m.home = q.home_id))) as eligible
    from private.report_confirmations q
    join public.members m on m.id = q.member_id
    where q.sent_at is null and q.skipped_at is null and q.next_attempt_at <= now()
      and ($1 is null or q.home_id = $1) and ($2 is null or q.report_month = $2)
    order by q.next_attempt_at, q.queued_at, q.home_id, q.report_month, q.member_id
    limit 50 for update of q skip locked
  ), claimed as (
    update private.report_confirmations q
    set next_attempt_at = now() + interval '5 minutes',
        skipped_at = case when due.eligible then null else now() end
    from due
    where (q.home_id, q.report_month, q.member_id) = (due.home_id, due.report_month, due.member_id)
    returning q.home_id, q.report_month, q.member_id, q.recipient_email, q.home_address, q.skipped_at
  )
  select c.home_id, c.report_month, c.member_id, c.recipient_email, c.home_address
  from claimed c where c.skipped_at is null;
$$;
