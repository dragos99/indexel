create table private.staged_meter_photos (
  object_key text primary key,
  created_at timestamptz not null default now()
);
create index on private.staged_meter_photos(created_at);
revoke all on private.staged_meter_photos from public, anon, authenticated, service_role;

create function public.stage_meter_photo(p_key text) returns void
language sql security definer set search_path='' as $$
  insert into private.staged_meter_photos(object_key) values(p_key);
$$;
revoke all on function public.stage_meter_photo(text) from public, anon, authenticated;
grant execute on function public.stage_meter_photo(text) to service_role;

create function private.claim_staged_meter_photo() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.staged_meter_photos where object_key = new.photo;
  if exists(select from private.replaced_meter_photos where object_key = new.photo) then
    raise exception 'Fotografia a expirat. Alege fotografia din nou.';
  end if;
  return new;
end $$;
revoke all on function private.claim_staged_meter_photo() from public, anon, authenticated;
create trigger claim_staged_meter_photo before insert or update of photo on public.readings
for each row execute function private.claim_staged_meter_photo();

create or replace function public.pending_replaced_photos(p_key text default null)
returns setof text language plpgsql security definer set search_path='' as $$
begin
  if p_key is null then
    with expired as (
      delete from private.staged_meter_photos where created_at < now() - interval '7 days'
      returning object_key
    )
    insert into private.replaced_meter_photos(object_key)
      select object_key from expired on conflict do nothing;
  end if;
  return query select p.object_key from private.replaced_meter_photos p
    where not p.removed and (p_key is null or p.object_key=p_key)
    order by p.object_key limit 100;
end $$;
