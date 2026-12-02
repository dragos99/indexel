create table private.report_confirmations (
  home_id uuid not null references public.homes(id) on delete cascade,
  report_month date not null,
  member_id uuid not null references public.members(id) on delete cascade,
  recipient_email text not null,
  home_address text not null,
  queued_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  skipped_at timestamptz,
  primary key (home_id, report_month, member_id)
);
alter table private.report_confirmations enable row level security;
revoke all on private.report_confirmations from public, anon, authenticated, service_role;
create index report_confirmations_due on private.report_confirmations (next_attempt_at, queued_at)
  where sent_at is null and skipped_at is null;

create function private.queue_report_confirmations() returns trigger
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
  where h.id = new.home and m.active and (m.role = 'admin' or (m.role = 'tenant' and m.home = h.id))
  on conflict do nothing;
  return new;
end $$;

revoke all on function private.queue_report_confirmations() from public, anon, authenticated, service_role;
create trigger report_completion_emails after insert on public.readings
  for each row execute function private.queue_report_confirmations();

-- Per-report delivery after an autosave and the scheduled recovery worker use the same lease.
create function public.claim_report_confirmations(p_home uuid default null, p_month date default null)
returns table (home_id uuid, report_month date, member_id uuid, recipient_email text, home_address text)
language sql security definer set search_path = '' as $$
  with due as materialized (
    select q.home_id, q.report_month, q.member_id,
      (m.active and m.email = q.recipient_email and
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

create function public.mark_report_confirmation_sent(p_home uuid, p_month date, p_member uuid)
returns void language sql security definer set search_path = '' as $$
  update private.report_confirmations q set sent_at = now()
  where q.home_id = $1 and q.report_month = $2 and q.member_id = $3
    and q.sent_at is null and q.skipped_at is null;
$$;

revoke all on function public.claim_report_confirmations(uuid, date) from public, anon, authenticated, service_role;
revoke all on function public.mark_report_confirmation_sent(uuid, date, uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_report_confirmations(uuid, date) to service_role;
grant execute on function public.mark_report_confirmation_sent(uuid, date, uuid) to service_role;
