create table private.meter_requests (
  kind text not null, person uuid not null, home_id uuid not null, at timestamptz not null
);
create index on private.meter_requests(at);
create index on private.meter_requests(kind, person, at);
create index on private.meter_requests(kind, home_id, at);
create function public.reserve_meter_request(p_kind text, p_person uuid, p_home uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare stamp timestamptz; midnight timestamptz; count_requests integer; oldest timestamptz;
begin
  if p_kind not in ('recognize','upload') or p_kind is null then raise exception 'Invalid action'; end if;
  perform pg_advisory_xact_lock(hashtextextended('member/'||p_kind||p_person,0));
  perform pg_advisory_xact_lock(hashtextextended('home/'||p_kind||p_home,0));
  stamp := clock_timestamp();
  midnight := date_trunc('day',stamp at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest';
  delete from private.meter_requests where at < stamp - interval '26 hours';
  select count(*),min(at) into count_requests,oldest from private.meter_requests
    where person=p_person and kind=p_kind and at > stamp - interval '1 minute';
  if count_requests >= (case p_kind when 'recognize' then 6 else 12 end) then
    return greatest(1,ceil(extract(epoch from oldest + interval '1 minute'-stamp))::int);
  end if;
  select count(*) into count_requests from private.meter_requests where home_id=p_home and kind=p_kind and at>=midnight;
  if count_requests >= (case p_kind when 'recognize' then 30 else 60 end) then
    return greatest(1,ceil(extract(epoch from (((stamp at time zone 'Europe/Bucharest')::date + 1)::timestamp at time zone 'Europe/Bucharest')-stamp))::int);
  end if;
  insert into private.meter_requests values(p_kind,p_person,p_home,stamp);
  return 0;
end $$;

create table private.replaced_meter_photos (object_key text primary key, removed boolean not null default false);
create index on private.replaced_meter_photos(object_key) where not removed;
create function private.track_replaced_photo() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.photo is distinct from new.photo then
    if exists(select from private.replaced_meter_photos where object_key=new.photo) then raise exception 'Fotografie înlocuită.'; end if;
    insert into private.replaced_meter_photos values(old.photo,false) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger track_replaced_photo before update of photo on public.readings for each row execute function private.track_replaced_photo();
create function public.pending_replaced_photos(p_key text default null) returns setof text
language sql security definer set search_path='' as $$
 select object_key from private.replaced_meter_photos where not removed and (p_key is null or object_key=p_key) order by object_key limit 100;
$$;
create function public.finish_photo_removal(p_key text) returns void language sql security definer set search_path='' as $$
 update private.replaced_meter_photos set removed=true where object_key=p_key;
$$;
revoke all on private.meter_requests,private.replaced_meter_photos from public,anon,authenticated,service_role;
revoke all on function private.track_replaced_photo(), public.pending_replaced_photos(text),public.finish_photo_removal(text),public.reserve_meter_request(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.pending_replaced_photos(text),public.finish_photo_removal(text),public.reserve_meter_request(text,uuid,uuid) to service_role;
