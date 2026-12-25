begin;
create type public.pelita_role as enum ('super_admin','admin','pembimbing','pemagang');
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nama text not null default '' check(length(nama)<=100),
  instansi text not null default '' check(length(instansi)<=120),
  divisi text not null default '' check(length(divisi)<=100),
  mulai date, selesai date, check (selesai>=mulai),
  role public.pelita_role not null default 'pemagang',
  is_active boolean not null default true,
  check(role<>'super_admin' or is_active)
);
create unique index pelita_one_super on public.profiles(role) where role='super_admin';
alter table public.profiles enable row level security;
revoke all on public.profiles from public,anon,authenticated;
grant select,update(nama,instansi) on public.profiles to authenticated;
create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy edit_profile on public.profiles for update to authenticated
  using (id=(select auth.uid()) and is_active) with check(id=(select auth.uid()) and is_active);

-- Do not trust registration metadata for authorization.
create function public.pelita_new_profile() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  insert into public.profiles(id) values(new.id);
  return new;
end;
$$;
revoke all on function public.pelita_new_profile() from public,anon,authenticated;
create trigger pelita_signup after insert on auth.users
  for each row execute function public.pelita_new_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create function public.pelita_my_role() returns public.pelita_role language sql
stable security definer set search_path='' as $$
  select role from public.profiles where id=auth.uid() and is_active
$$;

create table public.pelita_office (
  singleton boolean primary key default true check(singleton),
  opens time, closes time,
  lat double precision check(lat between -90 and 90),
  lng double precision check(lng between -180 and 180),
  radius_m integer check(radius_m between 1 and 100000),
  check((opens is null)=(closes is null) and (opens is null or opens<closes)),
  check(num_nonnulls(lat,lng,radius_m) in (0,3))
);
insert into public.pelita_office default values;
alter table public.pelita_office enable row level security;
revoke all on public.pelita_office from public,anon,authenticated;
grant select, update(opens,closes,lat,lng,radius_m) on public.pelita_office to authenticated;
create policy office_view on public.pelita_office for select to authenticated using ((select public.pelita_my_role()) is not null);
create policy office_admin on public.pelita_office for update to authenticated
 using ((select public.pelita_my_role()) in ('super_admin','admin'));

-- Roles are read from the database on each operation, even for an older JWT.
drop policy personal_entries on public.pelita_entries;
drop policy mentor_logs on public.pelita_entries;
drop policy personal_attendance on public.pelita_attendance;
drop policy mentor_history on public.pelita_attendance;
drop policy participants on public.pelita_links;
create policy link_access on public.pelita_links for select to authenticated using (
  (select public.pelita_my_role()) in ('super_admin','admin')
  or ((select public.pelita_my_role())='pembimbing' and mentor=(select auth.uid()))
  or ((select public.pelita_my_role())='pemagang' and student=(select auth.uid()))
);
create policy unlink on public.pelita_links for delete to authenticated using (
  ((select public.pelita_my_role())='pembimbing' and mentor=(select auth.uid()))
  or ((select public.pelita_my_role())='pemagang' and student=(select auth.uid()))
);
create function public.pelita_monitor(person uuid) returns boolean language sql
stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.id=person and p.role='pemagang' and
    (public.pelita_my_role() in ('admin','super_admin') or
     (public.pelita_my_role()='pembimbing' and p.is_active and exists(
       select 1 from public.pelita_links l where l.student=p.id and l.mentor=auth.uid()))))
$$;
create policy student_entries on public.pelita_entries for all to authenticated
  using (owner=(select auth.uid()) and (select public.pelita_my_role())='pemagang')
  with check (owner=(select auth.uid()) and (select public.pelita_my_role())='pemagang');
create policy monitor_logs on public.pelita_entries for select to authenticated
  using (kind='log' and public.pelita_monitor(owner));
create policy history_access on public.pelita_attendance for select to authenticated
  using ((owner=(select auth.uid()) and (select public.pelita_my_role())='pemagang') or public.pelita_monitor(owner));

create table public.pelita_evaluations (
  student uuid references public.profiles(id) on delete cascade,
  mentor uuid references public.profiles(id) on delete cascade,
  score integer not null check(score between 0 and 100),
  notes text not null check(length(trim(notes)) between 1 and 2000),
  updated_at timestamptz not null default now(),
  primary key(student,mentor)
);
alter table public.pelita_evaluations enable row level security;
revoke all on public.pelita_evaluations from public,anon,authenticated;
grant select on public.pelita_evaluations to authenticated;
create policy evaluation_read on public.pelita_evaluations for select to authenticated using(
  (student=(select auth.uid()) and (select public.pelita_my_role())='pemagang')
  or (select public.pelita_my_role()) in ('admin','super_admin')
  or (mentor=(select auth.uid()) and public.pelita_monitor(student))
);
create function public.pelita_evaluate(person uuid, grade integer, comments text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if public.pelita_my_role() is distinct from 'pembimbing' or not public.pelita_monitor(person)
    then raise exception 'Akses bimbingan tidak tersedia.'; end if;
  insert into public.pelita_evaluations(student,mentor,score,notes)
    values(person,auth.uid(),grade,trim(comments))
    on conflict(student,mentor) do update set score=excluded.score,notes=excluded.notes,updated_at=now();
end;
$$;

-- Only the super admin can manage admins. No client can create another super admin.
create function public.pelita_manage(person uuid, new_role public.pelita_role, active boolean,
  full_name text, institution text, division text, starts date, ends date, supervisor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.pelita_role;
  previous public.pelita_role;
begin
  perform 1 from public.profiles where id in (auth.uid(),person,supervisor) order by id for update;
  actor := public.pelita_my_role();
  select role into previous from public.profiles where id=person;
  if actor is null or actor not in ('super_admin','admin') or person=auth.uid()
    or previous is null or previous='super_admin' or new_role='super_admin'
    or (actor='admin' and (previous='admin' or new_role='admin'))
  then raise exception 'Tidak berwenang mengubah akun ini.'; end if;
  if active and new_role<>'pemagang' and not exists(
    select 1 from auth.users where id=person and email_confirmed_at is not null)
  then raise exception 'Verifikasi email akun sebelum memberikan peran ini.'; end if;
  if supervisor is not null and (not active or new_role<>'pemagang' or supervisor=person or not exists(
    select 1 from public.profiles where id=supervisor and role='pembimbing' and is_active))
  then raise exception 'Pilih pembimbing yang aktif.'; end if;
  if starts>ends then raise exception 'Tanggal akhir mendahului tanggal mulai.'; end if;
  update public.profiles set role=new_role,is_active=active,nama=trim(full_name),
    instansi=trim(institution),divisi=trim(division),mulai=starts,selesai=ends where id=person;
  if previous<>new_role or not active then
    delete from public.pelita_links where mentor=person or student=person;
    delete from public.pelita_invites where mentor=person;
  end if;
  if supervisor is null then
    delete from public.pelita_links where student=person;
  else
    insert into public.pelita_links(student,mentor) values(person,supervisor)
      on conflict(student) do update set mentor=excluded.mentor;
  end if;
end;
$$;

create function public.pelita_directory() returns table(
  person uuid, email text, verified boolean, nama text, instansi text, divisi text, mulai date, selesai date,
  role public.pelita_role, is_active boolean, supervisor uuid, logs bigint, waiting bigint, approved bigint,
  days bigint, present boolean)
language sql stable security definer set search_path='' as $$
  select p.id,u.email::text,u.email_confirmed_at is not null,p.nama,p.instansi,p.divisi,p.mulai,p.selesai,
    p.role,p.is_active,l.mentor,e.total,e.waiting,e.approved,a.days,coalesce(a.present,false)
  from public.profiles p join auth.users u on u.id=p.id
  left join public.pelita_links l on l.student=p.id
  left join lateral (select count(*) total,count(*) filter(where status='pending') waiting,
     count(*) filter(where status='approved') approved from public.pelita_entries
     where owner=p.id and kind='log') e on true
  left join lateral (select count(*) days,bool_or(day=(now() at time zone 'Asia/Jakarta')::date) present
     from public.pelita_attendance where owner=p.id) a on true
  where public.pelita_my_role() in ('super_admin','admin') or
    (public.pelita_my_role()='pembimbing' and l.mentor=auth.uid() and p.role='pemagang' and p.is_active)
  order by lower(u.email),p.id
$$;

-- Keep the previous validation logic behind role-checked entry points.
alter function public.pelita_review(uuid,uuid,text,text) rename to pelita_review_internal;
alter function public.pelita_invite(boolean) rename to pelita_invite_internal;
alter function public.pelita_clock(boolean,double precision,double precision,double precision) rename to pelita_clock_internal;
revoke all on function public.pelita_review_internal(uuid,uuid,text,text),
 public.pelita_invite_internal(boolean),public.pelita_clock_internal(boolean,double precision,double precision,double precision)
 from public,anon,authenticated;
create function public.pelita_review(entry_id uuid,expected_version uuid,decision text,note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.pelita_my_role() is distinct from 'pembimbing' or not exists(
    select 1 from public.pelita_entries where id=entry_id and public.pelita_monitor(owner))
  then raise exception 'Hanya pembimbing yang ditugaskan dapat meninjau.'; end if;
  perform public.pelita_review_internal(entry_id,expected_version,decision,note);
end;
$$;
create function public.pelita_invite(renew boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if public.pelita_my_role() is distinct from 'pembimbing' then raise exception 'Khusus pembimbing.'; end if;
  return public.pelita_invite_internal(renew);
end;
$$;
create or replace function public.pelita_connect(invitation uuid,mentor_email text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if public.pelita_my_role() is distinct from 'pemagang' then raise exception 'Khusus pemagang.'; end if;
  insert into public.pelita_links(student,mentor)
   select auth.uid(),i.mentor from public.pelita_invites i join auth.users u on u.id=i.mentor
   join public.profiles p on p.id=i.mentor where p.role='pembimbing' and p.is_active
    and i.code=invitation and lower(u.email)=lower(trim(mentor_email));
  if not found then raise exception 'Periksa email dan kode pembimbing aktif.'; end if;
exception when unique_violation then raise exception 'Sudah terhubung dengan pembimbing.';
end;
$$;
create or replace function public.pelita_contacts() returns table(person uuid,email text,is_mentor boolean)
language sql stable security definer set search_path='' as $$
 select u.id,u.email::text,l.student=auth.uid() from public.pelita_links l
 join auth.users u on u.id=case when l.student=auth.uid() then l.mentor else l.student end
 join public.profiles m on m.id=l.mentor and m.role='pembimbing' and m.is_active
 join public.profiles s on s.id=l.student and s.role='pemagang' and s.is_active
 where auth.uid() in (l.student,l.mentor)
$$;

alter table public.pelita_attendance add column late boolean,add column early boolean;
create function public.pelita_clock(check_out boolean,lat double precision,lng double precision,accuracy double precision)
returns void language plpgsql security definer set search_path='' as $$
declare
  office public.pelita_office;
  distance_m double precision;
  local_time timestamp := now() at time zone 'Asia/Jakarta';
begin
  if public.pelita_my_role() is distinct from 'pemagang' then raise exception 'Khusus pemagang aktif.'; end if;
  select * into office from public.pelita_office where singleton;
  if office.radius_m is not null then
    distance_m:=12742000*asin(sqrt(least(1.0,
      sin(radians(lat-office.lat)/2)^2+cos(radians(lat))*cos(radians(office.lat))*sin(radians(lng-office.lng)/2)^2)));
    if distance_m>office.radius_m then
      raise exception 'Di luar radius kantor (% m). Jarak sekitar % m.',office.radius_m,round(distance_m);
    end if;
  end if;
  perform public.pelita_clock_internal(check_out,lat,lng,accuracy);
  if check_out then
    update public.pelita_attendance set early=local_time::time<office.closes
      where owner=auth.uid() and day=local_time::date;
  else
    update public.pelita_attendance set late=date_trunc('minute',local_time)::time>office.opens
      where owner=auth.uid() and day=local_time::date;
  end if;
end;
$$;

revoke all on function public.pelita_my_role(), public.pelita_monitor(uuid),public.pelita_directory(),
 public.pelita_evaluate(uuid,integer,text),public.pelita_manage(uuid,public.pelita_role,boolean,text,text,text,date,date,uuid),
 public.pelita_invite(boolean),public.pelita_review(uuid,uuid,text,text),public.pelita_clock(boolean,double precision,double precision,double precision)
 from public,anon,authenticated;
grant execute on function public.pelita_my_role(), public.pelita_monitor(uuid),public.pelita_directory(),
 public.pelita_evaluate(uuid,integer,text),public.pelita_manage(uuid,public.pelita_role,boolean,text,text,text,date,date,uuid),
 public.pelita_invite(boolean),public.pelita_review(uuid,uuid,text,text),public.pelita_clock(boolean,double precision,double precision,double precision)
 to authenticated;
notify pgrst,'reload schema';
commit;
