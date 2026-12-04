create table private.reading_parts (
 home uuid not null references public.homes on delete cascade, month date not null, meter public.meter not null,
 value numeric(16,3), photo text, primary key(home,month,meter)
);
revoke all on private.reading_parts from public,anon,authenticated,service_role;

create function public.meter_part(h uuid, period date, kind public.meter, op text, amount numeric, object_key text, person uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v numeric; k text; old_key text; existing boolean; allowed public.meter[];
begin
 if not exists(select from public.members m where m.id=person and m.active and (m.home=h or m.role='admin')) then raise exception 'Acces interzis'; end if;
 select meters into allowed from public.meter_sets where home=h and since<=period order by since desc limit 1;
 if allowed is null or not(kind=any(allowed)) or extract(day from period)<>1 or period>=date_trunc('month',now() at time zone 'Europe/Bucharest')::date then raise exception 'Contor indisponibil'; end if;
 perform pg_advisory_xact_lock(hashtextextended(h::text||period::text||kind::text,0));
 select r.value,r.photo into v,k from public.readings r where r.home=h and r.month=period and r.meter=kind;
 existing:=found;
 if not existing then
   select d.value,d.photo into v,k from private.reading_parts d where d.home=h and d.month=period and d.meter=kind;
 end if;
 perform set_config('indexel.actor',person::text,true);
 old_key:=k;
 if op='amount' then
   if amount is null or amount<0 then raise exception 'Index invalid'; end if;
   if v is not distinct from amount then return jsonb_build_object('value',v::text,'key',k,'complete',existing); end if;
   v:=amount;
 elsif op='photo' then
   if k is not distinct from object_key then return jsonb_build_object('value',v::text,'key',k,'complete',existing); end if;
   delete from private.staged_meter_photos where private.staged_meter_photos.object_key=$6;
   if not found then raise exception 'Fotografia a expirat. Alege fotografia din nou.'; end if;
   k:=object_key;
 elsif op='remove' then
   if existing or k is distinct from object_key then return '{}'::jsonb; end if;
   k:=null;
 elsif op='read' then
   return jsonb_build_object('value',v::text,'key',k,'complete',existing);
 else raise exception 'Operațiune invalidă';
 end if;
 if v is not null and k is not null then
   perform public.save_reading(person,h,period,kind,v,k,case when existing then old_key end);
   delete from private.reading_parts d where d.home=h and d.month=period and d.meter=kind;
 else
   insert into private.reading_parts values(h,period,kind,v,k)
   on conflict(home,month,meter) do update set value=excluded.value,photo=excluded.photo;
 end if;
 if not existing and old_key is not null and old_key is distinct from k then
   insert into private.replaced_meter_photos values(old_key,false) on conflict do nothing;
 end if;
 return jsonb_build_object('value',v::text,'key',k,'notify',not existing and v is not null and k is not null,'complete',v is not null and k is not null);
end $$;
revoke all on function public.meter_part(uuid,date,public.meter,text,numeric,text,uuid) from public,anon,authenticated;
grant execute on function public.meter_part(uuid,date,public.meter,text,numeric,text,uuid) to service_role;

create trigger audit after insert or update on private.reading_parts for each row execute function private.audit();
create or replace function public.report_authors() returns table (
  home uuid, month date, meter public.meter, member_id uuid, label text
) language sql stable security definer set search_path = '' as $$
  select distinct r.home, r.month, r.meter, m.id, coalesce(m.display_name, m.email)
  from public.events e
  join public.readings r on r.home = e.home and r.month::text = e.details->'after'->>'month'
    and r.meter::text = e.details->'after'->>'meter'
  join public.members m on m.id = e.actor
  where e.action in ('readings.INSERT','readings.UPDATE','reading_parts.INSERT','reading_parts.UPDATE') and private.access(r.home);
$$;
