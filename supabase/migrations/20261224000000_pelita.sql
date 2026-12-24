begin;
create table public.pelita_entries (
  id uuid primary key,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('log','agenda')),
  day date not null,
  title text not null check (length(trim(title)) between 1 and 120),
  details text not null check (length(details) <= 3000),
  start_time time,
  photo text check (length(photo) <= 1500000 and photo like 'data:image/jpeg;base64,%'),
  created_at timestamptz not null default now(),
  check ((kind = 'log' and length(trim(details)) > 0) or
         (kind = 'agenda' and start_time is not null and photo is null))
);
create index pelita_entries_owner_day on public.pelita_entries(owner,day);
alter table public.pelita_entries enable row level security;
revoke all on public.pelita_entries from anon, authenticated, public;
grant select,insert,update,delete on public.pelita_entries to authenticated;
create policy personal_entries on public.pelita_entries for all to authenticated
using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create table public.pelita_attendance (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  arrived timestamptz not null default now(),
  departed timestamptz check (departed >= arrived),
  primary key (owner,day)
);
alter table public.pelita_attendance enable row level security;
revoke all on public.pelita_attendance from anon, authenticated, public;
grant select on public.pelita_attendance to authenticated;
create policy personal_attendance on public.pelita_attendance for select to authenticated
using (owner = (select auth.uid()));

-- Jam server, satu pasang masuk/pulang per hari kerja (WIB).
create function public.pelita_clock(check_out boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if auth.uid() is null then raise exception 'Silakan masuk kembali'; end if;
  if check_out then
    update public.pelita_attendance set departed = now()
      where owner = auth.uid() and day = today and departed is null;
    if not found then raise exception 'Muat ulang data presensi'; end if;
  else
    insert into public.pelita_attendance(day) values(today);
  end if;
end;
$$;
revoke all on function public.pelita_clock(boolean) from public, anon;
grant execute on function public.pelita_clock(boolean) to authenticated;
commit;
