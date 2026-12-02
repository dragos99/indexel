create type public.meter as enum ('cold_bath','hot_bath','cold_kitchen','hot_kitchen','gas','electric');
create table public.homes (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 120),
 address text not null, first_month date not null check(extract(day from first_month)=1)
);
create table public.members (
 id uuid primary key references auth.users on delete cascade, email text not null,
 role text not null default 'tenant' check(role in ('admin','tenant')), active boolean not null default true,
 home uuid references public.homes, reminders boolean not null default true
);
create table public.invitations (home uuid primary key references public.homes, token uuid unique not null default gen_random_uuid());
create table public.meter_sets (home uuid references public.homes, since date not null check(extract(day from since)=1),
 meters public.meter[] not null check(cardinality(meters)>0), primary key(home,since));
create table public.readings (home uuid references public.homes, month date not null, meter public.meter not null,
 value numeric(16,3) not null check(value>=0), photo text not null, primary key(home,month,meter));
create table public.events(id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
 home uuid, subject uuid, action text not null, details jsonb not null);
create table public.deliveries(day date, member uuid references public.members, primary key(day,member));
create schema if not exists private;
create function private.admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.members where id=auth.uid() and role='admin' and active)
$$;
create function private.access(h uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.members where id=auth.uid() and active and (home=h or role='admin'))
$$;
grant usage on schema private to authenticated;
alter table public.members enable row level security;
alter table public.homes enable row level security;
alter table public.invitations enable row level security;
alter table public.meter_sets enable row level security;
alter table public.readings enable row level security;
alter table public.events enable row level security;
alter table public.deliveries enable row level security;
revoke all on public.members,public.homes,public.invitations,public.meter_sets,public.readings,public.events,public.deliveries from anon, authenticated;
grant select on public.members,public.homes,public.invitations,public.meter_sets,public.readings,public.events to authenticated;
grant all on public.members,public.homes,public.invitations,public.meter_sets,public.readings,public.events,public.deliveries to service_role;
create policy members_view on public.members for select to authenticated using(id=auth.uid() or private.admin());
create policy homes_view on public.homes for select to authenticated using(private.access(id));
create policy invitations_view on public.invitations for select to authenticated using(private.admin());
create policy sets_view on public.meter_sets for select to authenticated using(private.access(home));
create policy readings_view on public.readings for select to authenticated using(private.access(home));
create policy events_view on public.events for select to authenticated using(private.admin());

create function private.profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.members(id,email) values(new.id,new.email) on conflict(id) do update set email=excluded.email;
 return new;
end $$;
create trigger profile after insert or update of email on auth.users for each row execute function private.profile();
insert into public.members(id,email) select id,email from auth.users where email is not null;
create function public.join_home(invite uuid) returns void language plpgsql security definer set search_path='' as $$
declare h uuid;
begin
 select home into strict h from public.invitations where token=invite;
 update public.members set home=h where id=auth.uid() and active and (home is null or home=h);
 if not found then raise exception 'Acces indisponibil'; end if;
end $$;
create function public.set_reminders(enabled boolean) returns void language sql security definer set search_path='' as $$
 update public.members set reminders=enabled where id=auth.uid() and active
$$;
create function public.manage_member(person uuid, new_role text, enabled boolean, location uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(174292);
 if not private.admin() then raise exception 'Acces interzis'; end if;
 update public.members set role=new_role,active=enabled,home=location where id=person;
 if not exists(select from public.members where role='admin' and active) then raise exception 'Este necesar un administrator activ'; end if;
end $$;
create function public.configure_home(h uuid,title text,street text,first date,selected public.meter[]) returns uuid language plpgsql security definer set search_path='' as $$
declare effective date;
begin
 if not private.admin() then raise exception 'Acces interzis'; end if;
 if h is null then
 insert into public.homes(name,address,first_month) values(trim(title),trim(street),first) returning id into h;
 insert into public.invitations(home) values(h);
 effective:=first;
 else
 update public.homes set name=trim(title),address=trim(street) where id=h;
 select greatest(first_month,date_trunc('month',now() at time zone 'Europe/Bucharest')::date) into effective from public.homes where id=h;
 end if;
 insert into public.meter_sets values(h,effective,array(select distinct unnest(selected))) on conflict(home,since) do update set meters=excluded.meters;
 return h;
end $$;
create function public.rotate_invite(h uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.admin() then raise exception 'Acces interzis'; end if;
 update public.invitations set token=gen_random_uuid() where home=h;
end $$;

-- Only the photo service can finalize a reading, after confirming the private object exists.
create function public.save_reading(person uuid,h uuid,period date,kind public.meter,amount numeric,object_key text,previous_photo text) returns void language plpgsql security definer set search_path='' as $$
declare allowed public.meter[]; existing text;
begin
 if not exists(select from public.members where id=person and active and (home=h or role='admin')) then raise exception 'Acces interzis'; end if;
 if extract(day from period)<>1 or period>=date_trunc('month',now() at time zone 'Europe/Bucharest')::date then raise exception 'Lună invalidă'; end if;
 select meters into allowed from public.meter_sets where home=h and since<=period order by since desc limit 1;
 if allowed is null or not(kind=any(allowed)) then raise exception 'Contor indisponibil'; end if;
 perform pg_advisory_xact_lock(hashtextextended(h::text||period::text||kind::text,0));
 select photo into existing from public.readings where home=h and month=period and meter=kind;
 if existing is distinct from previous_photo then raise exception 'Citirea s-a schimbat. Reîncarcă luna.'; end if;
 perform set_config('indexel.actor',person::text,true);
 insert into public.readings values(h,period,kind,amount,object_key) on conflict(home,month,meter) do update set value=excluded.value, photo=excluded.photo;
end $$;
create function private.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare after_row jsonb:=to_jsonb(new)-'token'; before_row jsonb:=case when tg_op='UPDATE' then to_jsonb(old)-'token' end;
begin
 insert into public.events(actor,home,subject,action,details) values(coalesce(auth.uid(),nullif(current_setting('indexel.actor',true),'')::uuid),
 case when tg_table_name='homes' then (after_row->>'id')::uuid else (after_row->>'home')::uuid end,
 case when tg_table_name='members' then (after_row->>'id')::uuid end,tg_table_name||'.'||tg_op,jsonb_build_object('before',before_row,'after',after_row));
 return new;
end $$;
do $$ declare t text; begin foreach t in array array['members','homes','meter_sets','invitations','readings'] loop
 execute format('create trigger audit after insert or update on public.%I for each row execute function private.audit()',t);
end loop; end $$;
revoke execute on function public.save_reading(uuid,uuid,date,public.meter,numeric,text,text) from public,anon,authenticated;
grant execute on function public.save_reading(uuid,uuid,date,public.meter,numeric,text,text) to service_role;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname in ('join_home','set_reminders','manage_member','configure_home','rotate_invite') loop
 execute format('revoke all on function %s from public,anon',f);
 execute format('grant execute on function %s to authenticated',f);
end loop; end $$;
