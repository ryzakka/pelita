begin;

-- The office list is validated and replaced atomically with the weekly policy.
create function public.pelita_sites_valid(sites jsonb) returns boolean
language sql immutable set search_path='' as $$
 select jsonb_typeof(sites)='array' and jsonb_array_length(sites)<=50 and not exists(
   select from jsonb_array_elements(sites) as t(s)
   where not coalesce(
     jsonb_typeof(s->'name')='string' and length(trim(s->>'name')) between 1 and 80
     and jsonb_typeof(s->'lat')='number' and (s->>'lat')::float8 between -90 and 90
     and jsonb_typeof(s->'lng')='number' and (s->>'lng')::float8 between -180 and 180
     and jsonb_typeof(s->'radius_m')='number' and (s->>'radius_m')::integer between 1 and 100000,
     false)
 )
$$;
alter table public.pelita_office
 add column sites jsonb not null default '[]' check(public.pelita_sites_valid(sites)),
 add column enforce_radius boolean not null default false,
 add column weekdays integer[] not null default array[1,2,3,4,5,6,7]
   check(cardinality(weekdays) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7]),
 add column grace integer not null default 0 check(grace between 0 and 240),
 add column require_selfie boolean not null default true,
 add column allow_wfh boolean not null default true,
 add column allow_field boolean not null default true,
 add constraint require_sites check(not enforce_radius or jsonb_array_length(sites)>0);
update public.pelita_office set
 sites=jsonb_build_array(jsonb_build_object('name','Kantor utama','lat',lat,'lng',lng,'radius_m',radius_m)),
 enforce_radius=true,allow_wfh=false,allow_field=false where radius_m is not null;

-- Retire the previous endpoint so that it cannot bypass the new checks.
drop function public.pelita_clock(boolean,double precision,double precision,double precision);
drop function public.pelita_clock_internal(boolean,double precision,double precision,double precision);
alter table public.pelita_office drop column lat,drop column lng,drop column radius_m;
grant update(sites,enforce_radius,weekdays,grace,require_selfie,allow_wfh,allow_field)
 on public.pelita_office to authenticated;

alter table public.pelita_attendance
 alter column arrived drop not null,
 add column mode text not null default 'office' check(mode in ('office','wfh','field','leave','sick')),
 add column reason text check(length(reason)<=500),
 add column arrival_selfie text,
 add column departure_selfie text,
 add column recorded_at timestamptz;
update public.pelita_attendance set recorded_at=arrived;
alter table public.pelita_attendance alter column recorded_at set default now(), alter column recorded_at set not null,
 add constraint valid_absence check(
  case when mode in ('leave','sick') then arrived is null and departed is null and
    arrival_gps is null and departure_gps is null and arrival_selfie is null and departure_selfie is null
  else arrived is not null end);

create function public.pelita_attend(check_out boolean, expected_day date, work_mode text,
 note text,lat double precision,lng double precision,accuracy double precision,selfie text)
returns void language plpgsql security definer set search_path='' as $$
declare
 cfg public.pelita_office;
 local_now timestamp := now() at time zone 'Asia/Jakarta';
 today date := local_now::date;
 prev public.pelita_attendance;
 gps jsonb;
 nearest record;
 absent boolean := work_mode in ('leave','sick');
begin
 if public.pelita_my_role() is distinct from 'pemagang' then raise exception 'Khusus pemagang aktif.'; end if;
 if expected_day is distinct from today then raise exception 'Tanggal berubah. Muat ulang halaman.'; end if;
 if check_out is null or work_mode is null or work_mode not in ('office','wfh','field','leave','sick')
 then raise exception 'Jenis presensi tidak valid.'; end if;
 select * into strict cfg from public.pelita_office where singleton for share;
 if check_out then
   select * into prev from public.pelita_attendance where owner=auth.uid() and day=today for update;
   if not found or prev.departed is not null or absent or prev.mode<>work_mode
     then raise exception 'Presensi pulang tidak sesuai. Muat ulang halaman.'; end if;
 else
   if not (extract(isodow from today)::integer=any(cfg.weekdays)) then raise exception 'Hari ini bukan hari kerja.'; end if;
   if (work_mode='wfh' and not cfg.allow_wfh) or (work_mode='field' and not cfg.allow_field)
     then raise exception 'Jenis presensi dinonaktifkan admin.'; end if;
   if work_mode<>'office' and (coalesce(note,'') !~ '[^[:space:]]' or length(note)>500)
     then raise exception 'Isi keterangan maksimal 500 karakter.'; end if;
 end if;

 if not absent then
   if cfg.require_selfie and selfie is null then raise exception 'Ambil selfie terlebih dahulu.'; end if;
   if selfie is not null and (length(selfie) not between 100 and 500000
     or selfie not like 'data:image/jpeg;base64,/9j/%'
     or right(encode(decode(substr(selfie,24),'base64'),'hex'),4)<>'ffd9')
     then raise exception 'Foto tidak valid. Ambil ulang selfie.'; end if;
   if work_mode in ('office','field') then
     if lat is null or lng is null or accuracy is null or lat not between -90 and 90
       or lng not between -180 and 180 or accuracy not between 0 and 40075000
       then raise exception 'Lokasi tidak valid. Ambil ulang GPS.'; end if;
     gps:=jsonb_build_object('lat',lat,'lng',lng,'accuracy',accuracy);
     if work_mode='office' and jsonb_array_length(cfg.sites)>0 then
       -- Prefer any containing circle, even if another office centre is closer.
       select * into nearest from (
         select site.name,site.radius_m,12742000*asin(sqrt(least(1.0,
           sin(radians(pelita_attend.lat-site.lat)/2)^2+cos(radians(pelita_attend.lat))*cos(radians(site.lat))*sin(radians(pelita_attend.lng-site.lng)/2)^2))) as distance_m
         from jsonb_to_recordset(cfg.sites) site(name text,lat float8,lng float8,radius_m integer)
       ) x order by (x.distance_m<=x.radius_m) desc,x.distance_m limit 1;
       if cfg.enforce_radius and nearest.distance_m>nearest.radius_m then
         raise exception 'Di luar radius kantor. Jarak ke % sekitar % m, radius % m.',nearest.name,round(nearest.distance_m),nearest.radius_m;
       end if;
       gps:=gps||jsonb_build_object('office',nearest.name,'distance',round(nearest.distance_m),'radius',nearest.radius_m);
     end if;
   end if;
 end if;

 if check_out then
   update public.pelita_attendance set departed=now(),departure_gps=gps,departure_selfie=selfie,
      early=local_now::time<cfg.closes where owner=auth.uid() and day=today;
 else
   insert into public.pelita_attendance(day,mode,reason,arrived,arrival_gps,arrival_selfie,late)
     values(today,work_mode,case when work_mode<>'office' then trim(note) end,
       case when not absent then now() end,gps,case when not absent then selfie end,
       case when not absent then date_trunc('minute',local_now)>today+cfg.opens+make_interval(mins=>cfg.grace) end);
 end if;
exception when unique_violation then raise exception 'Presensi hari ini sudah tercatat.';
end;
$$;
revoke all on function public.pelita_attend(boolean,date,text,text,float8,float8,float8,text) from public,anon;
grant execute on function public.pelita_attend(boolean,date,text,text,float8,float8,float8,text) to authenticated;

drop function public.pelita_directory();
create function public.pelita_directory() returns table(
  person uuid, email text, verified boolean, nama text, instansi text, divisi text, mulai date, selesai date,
  role public.pelita_role, is_active boolean, supervisor uuid, logs bigint, waiting bigint, approved bigint,
  days bigint, present boolean, today_mode text)
language sql stable security definer set search_path='' as $$
  select p.id,u.email::text,u.email_confirmed_at is not null,p.nama,p.instansi,p.divisi,p.mulai,p.selesai,
    p.role,p.is_active,l.mentor,e.total,e.waiting,e.approved,a.days,coalesce(a.present,false),a.today_mode
  from public.profiles p join auth.users u on u.id=p.id
  left join public.pelita_links l on l.student=p.id
  left join lateral (select count(*) total,count(*) filter(where status='pending') waiting,
     count(*) filter(where status='approved') approved from public.pelita_entries
     where owner=p.id and kind='log') e on true
  left join lateral (select count(arrived) days,
     bool_or(day=(now() at time zone 'Asia/Jakarta')::date and arrived is not null) present,
     max(mode) filter(where day=(now() at time zone 'Asia/Jakarta')::date) today_mode
     from public.pelita_attendance where owner=p.id) a on true
  where public.pelita_my_role() in ('super_admin','admin') or
    (public.pelita_my_role()='pembimbing' and l.mentor=auth.uid() and p.role='pemagang' and p.is_active)
  order by lower(u.email),p.id
$$;

revoke all on function public.pelita_directory() from public,anon;
grant execute on function public.pelita_directory() to authenticated;

notify pgrst,'reload schema';
commit;
