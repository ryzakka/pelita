begin;

-- An invite permits linking oneself as a student, never reading another student's data.
create table public.pelita_invites (
  mentor uuid primary key references auth.users(id) on delete cascade,
  code uuid unique not null default gen_random_uuid()
);
create table public.pelita_links (
  student uuid primary key references auth.users(id) on delete cascade,
  mentor uuid not null references auth.users(id) on delete cascade,
  check (student <> mentor)
);
create index pelita_links_mentor on public.pelita_links(mentor);
alter table public.pelita_links enable row level security;
alter table public.pelita_invites enable row level security;
revoke all on public.pelita_links, public.pelita_invites from public, anon, authenticated;
grant select, delete on public.pelita_links to authenticated;
create policy participants on public.pelita_links for all to authenticated
  using ((select auth.uid()) in (student,mentor)) with check (false);

create function public.pelita_invite(renew boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  insert into public.pelita_invites(mentor) values(auth.uid())
    on conflict (mentor) do update set code = gen_random_uuid() where renew;
  return (select code from public.pelita_invites where mentor=auth.uid());
end;
$$;

create function public.pelita_connect(invitation uuid, mentor_email text) returns void
language plpgsql security definer set search_path='' as $$
begin
  insert into public.pelita_links(student,mentor)
    select auth.uid(), i.mentor from public.pelita_invites i
    join auth.users u on i.mentor=u.id
    where i.code=invitation and i.mentor<>auth.uid()
      and lower(u.email)=lower(trim(mentor_email));
  if not found then raise exception 'Periksa email dan kode pembimbing. Gunakan akun yang berbeda.'; end if;
exception when unique_violation then raise exception 'Putuskan hubungan sebelumnya terlebih dahulu.';
end;
$$;

create function public.pelita_contacts() returns table(person uuid, email text, is_mentor boolean)
language sql stable security definer set search_path='' as $$
  select u.id,u.email::text,l.student=auth.uid()
  from public.pelita_links l join auth.users u on
    u.id=case when l.student=auth.uid() then l.mentor else l.student end
  where auth.uid() in (l.student,l.mentor)
  order by u.email;
$$;

create policy mentor_logs on public.pelita_entries for select to authenticated
  using (kind='log' and owner in (select student from public.pelita_links where mentor=(select auth.uid())));
create policy mentor_history on public.pelita_attendance for select to authenticated
  using (owner in (select student from public.pelita_links where mentor=(select auth.uid())));

alter table public.pelita_entries
  add column status text not null default 'pending' check(status in ('pending','approved','revision')),
  add column feedback text,
  add column reviewed_by uuid,
  add column reviewed_at timestamptz,
  add column version uuid not null default gen_random_uuid();

-- Owners can write content only. A new version invalidates any open review.
revoke insert, update on public.pelita_entries from authenticated;
grant insert(id,kind,day,title,details,start_time,photo),
      update(day,title,details,start_time,photo) on public.pelita_entries to authenticated;
create policy lock_approved_updates on public.pelita_entries as restrictive for update to authenticated
  using(status <> 'approved');
create policy lock_approved_deletes on public.pelita_entries as restrictive for delete to authenticated
  using(status <> 'approved');
create function public.pelita_reset_review() returns trigger
language plpgsql set search_path='' as $$
begin
  new.status := 'pending';
  new.feedback := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.version := gen_random_uuid();
  return new;
end;
$$;
create trigger reset_review before update of day,title,details,start_time,photo
  on public.pelita_entries for each row execute function public.pelita_reset_review();

create function public.pelita_review(entry_id uuid, expected_version uuid, decision text, note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if decision is null or decision not in ('approved','revision') or length(note)>1000
     or (decision='revision' and coalesce(note,'') !~ '[^[:space:]]')
  then raise exception 'Sertakan catatan untuk permintaan revisi.'; end if;
  update public.pelita_entries e set status=decision,feedback=nullif(trim(note),''),
    reviewed_by=auth.uid(), reviewed_at=now(), version=gen_random_uuid()
    where e.id=entry_id and e.version=expected_version and e.kind='log' and e.status='pending'
      and exists(select 1 from public.pelita_links l where l.student=e.owner and l.mentor=auth.uid());
  if not found then raise exception 'Logbook atau akses berubah. Muat ulang data.'; end if;
end;
$$;

-- Legacy records have null coordinates. New events require a position for each timestamp.
alter table public.pelita_attendance add column arrival_gps jsonb, add column departure_gps jsonb;
drop function public.pelita_clock(boolean);
create function public.pelita_clock(check_out boolean, lat double precision, lng double precision, accuracy double precision)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Jakarta')::date;
  gps jsonb := jsonb_build_object('lat',lat,'lng',lng,'accuracy',accuracy);
begin
  if auth.uid() is null then raise exception 'Silakan masuk kembali'; end if;
  if check_out is null or lat is null or lng is null or accuracy is null or
     lat not between -90 and 90 or lng not between -180 and 180 or accuracy not between 0 and 40075000
  then raise exception 'Lokasi tidak valid. Ambil ulang GPS.'; end if;
  if check_out then
    update public.pelita_attendance set departed=now(),departure_gps=gps
      where owner=auth.uid() and day=today and departed is null;
    if not found then raise exception 'Muat ulang data presensi'; end if;
  else
    insert into public.pelita_attendance(day,arrival_gps) values(today,gps);
  end if;
end;
$$;

revoke execute on function public.pelita_invite(boolean), public.pelita_connect(uuid,text),
  public.pelita_contacts(), public.pelita_review(uuid,uuid,text,text),
  public.pelita_clock(boolean,double precision,double precision,double precision),
  public.pelita_reset_review() from public, anon, authenticated;
grant execute on function public.pelita_invite(boolean), public.pelita_connect(uuid,text),
  public.pelita_contacts(), public.pelita_review(uuid,uuid,text,text),
  public.pelita_clock(boolean,double precision,double precision,double precision) to authenticated;
notify pgrst, 'reload schema';
commit;
