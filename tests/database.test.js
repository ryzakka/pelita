import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("Kebijakan akses per akun dan batas presensi harian", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const alice = crypto.randomUUID(),
    bob = crypto.randomUUID();
  // Emulate only the Supabase Auth objects used by this migration.
  await db.exec(`
   create role anon;
   create role authenticated;
   create schema auth;
   create table auth.users (id uuid primary key,email text);
   insert into auth.users values ('${alice}','alice@example.org'), ('${bob}','bob@example.org');
   create function auth.uid() returns uuid language sql stable as
     $$ select current_setting('test.uid')::uuid $$;
   grant usage on schema auth to authenticated;
 `);
  await db.exec(
    await readFile("supabase/migrations/20261224000000_pelita.sql", "utf8"),
  );
  await db.exec(`set role authenticated; set test.uid = '${alice}'`);
  await db.exec("reset role");
  await db.exec(
    await readFile("supabase/migrations/20261225000000_bimbingan.sql", "utf8"),
  );
  await db.exec("set role authenticated");
  const clock = (out) =>
    db.query("select public.pelita_clock($1,-6.22,106.81,9)", [out]);
  await assert.rejects(
    db.query("select public.pelita_clock(false,null,100,3)"),
    /Lokasi/,
  );
  await assert.rejects(
    db.query("select public.pelita_clock(false,95,100,3)"),
    /Lokasi/,
  );
  await db.exec(
    `insert into public.pelita_entries (id,kind,day,title,details) values (gen_random_uuid(),'log',current_date,'Catatan','Kegiatan')`,
  );
  await assert.rejects(clock(true), /Muat ulang/);
  await clock(false);
  await assert.rejects(clock(false), /duplicate key/);
  await clock(true);
  await assert.rejects(clock(true), /Muat ulang/);
  const rows = async (table) =>
    (await db.query("select * from public." + table)).rows;
  assert.equal((await rows("pelita_entries"))[0].owner, alice);
  assert.ok((await rows("pelita_attendance"))[0].departed);
  await db.exec(`set test.uid = '${bob}'`);
  assert.equal((await rows("pelita_entries")).length, 0);
  assert.equal((await rows("pelita_attendance")).length, 0);
  await assert.rejects(
    db.exec("update public.pelita_attendance set departed=null"),
    /permission denied/,
  );
  await clock(false);
  assert.equal((await rows("pelita_attendance"))[0].owner, bob);
  const history = await rows("pelita_attendance");
  assert.equal(history[0].arrival_gps.lat, -6.22);
  const invite = async (renew) =>
    (await db.query("select public.pelita_invite($1) as code", [renew])).rows[0]
      .code;
  const expired = await invite(false);
  const code = await invite(true);
  assert.notEqual(expired, code);
  const connect = (token, name = "bob@example.org") =>
    db.query("select public.pelita_connect($1,$2)", [token, name]);
  await assert.rejects(connect(code), /berbeda/);
  await db.exec(`set test.uid='${alice}'`);
  await assert.rejects(connect(expired), /Periksa/);
  await assert.rejects(connect(code, "wrong@example.org"), /Periksa/);
  await db.exec(
    `insert into public.pelita_entries (id,kind,day,title,details,start_time) values (gen_random_uuid(),'agenda',current_date,'Private','','10:00')`,
  );
  const log = (await rows("pelita_entries")).find((e) => e.kind === "log");
  const review = (version, decision = "approved", note = "") =>
    db.query("select public.pelita_review($1,$2,$3,$4)", [
      log.id,
      version,
      decision,
      note,
    ]);
  await assert.rejects(review(log.version), /berubah/);
  await assert.rejects(
    db.exec("update public.pelita_entries set status='approved'"),
    /permission denied/,
  );
  await connect(code);
  assert.equal(
    (await db.query("select * from public.pelita_contacts()")).rows[0].email,
    "bob@example.org",
  );
  await db.exec(`set test.uid='${bob}'`);
  assert.equal((await rows("pelita_entries")).length, 1);
  assert.equal((await rows("pelita_attendance")).length, 2);
  assert.equal(
    (await db.query("update public.pelita_entries set title='No' returning id"))
      .rows.length,
    0,
  );
  await assert.rejects(review(log.version, "revision"), /catatan/);
  await review(log.version, "revision", "Perbaiki");
  await db.exec(`set test.uid='${alice}'`);
  const revised = (
    await db.query(
      "update public.pelita_entries set title='Baru' where kind='log' returning *",
    )
  ).rows[0];
  assert.equal(revised.status, "pending");
  assert.equal(revised.feedback, null);
  await db.exec(`set test.uid='${bob}'`);
  await assert.rejects(review(log.version), /berubah/);
  await review(revised.version);
  await db.exec(`set test.uid='${alice}'`);
  assert.equal(
    (
      await db.query(
        "update public.pelita_entries set title='No' where kind='log' returning id",
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query(
        "delete from public.pelita_entries where kind='log' returning id",
      )
    ).rows.length,
    0,
  );
  await db.exec("delete from public.pelita_links");
  await db.exec(`set test.uid='${bob}'`);
  assert.equal((await rows("pelita_entries")).length, 0);
  assert.equal((await rows("pelita_attendance")).length, 1);
  await db.exec("set role anon");
  await assert.rejects(invite(false), /permission denied/);
  await assert.rejects(clock(false), /permission denied/);
  await assert.rejects(rows("pelita_entries"), /permission denied/);
});

test("Peran, penempatan, jam kerja, radius, evaluasi, dan penonaktifan", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const [owner, admin, mentor, other, student] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  await db.exec(`create role anon; create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 grant usage on schema auth to authenticated;
 insert into auth.users values ('${owner}','owner@example.org',now())`);
  for (const file of [
    "20261224000000_pelita",
    "20261225000000_bimbingan",
    "20261226000000_roles",
  ])
    await db.exec(
      await readFile("supabase/migrations/" + file + ".sql", "utf8"),
    );
  await db.exec(
    `update public.profiles set role='super_admin' where id='${owner}'`,
  );
  for (const person of [admin, mentor, other, student])
    await db.query("insert into auth.users values($1,$2,now())", [
      person,
      person + "@example.org",
    ]);
  const as = (id) => db.exec(`set role authenticated; set test.uid='${id}'`);
  const rows = async (q) => (await db.query(q)).rows;
  const manage = (id, role, supervisor = null, active = true) =>
    db.query(
      "select public.pelita_manage($1,$2,$3,'Test','Kampus','IT',current_date,current_date+7,$4)",
      [id, role, active, supervisor],
    );
  const clock = (lat = -6.22) =>
    db.query("select public.pelita_clock(false,$1,106.81,4)", [lat]);
  const review = () =>
    db.query("select public.pelita_review($1,$2,'approved','OK')", [
      entry.id,
      entry.version,
    ]);
  const evaluate = () =>
    db.query("select public.pelita_evaluate($1,95,'Baik')", [student]);
  await as(student);
  assert.equal((await rows("select role from profiles"))[0].role, "pemagang");
  assert.equal((await rows("select * from pelita_directory()")).length, 0);
  await assert.rejects(
    db.exec("update profiles set role='admin'"),
    /permission denied/,
  );
  await assert.rejects(manage(student, "admin"), /berwenang/);
  await assert.rejects(db.exec("select pelita_invite(false)"), /Khusus/);
  await assert.rejects(
    db.exec("select pelita_clock_internal(false,0,0,10)"),
    /permission denied/,
  );
  await as(owner);
  await assert.rejects(manage(owner, "pemagang"), /berwenang/);
  await assert.rejects(manage(admin, "super_admin"), /berwenang/);
  await manage(admin, "admin");
  await as(admin);
  await assert.rejects(manage(owner, "pemagang"), /berwenang/);
  await assert.rejects(manage(mentor, "admin"), /berwenang/);
  await manage(mentor, "pembimbing");
  await manage(other, "pembimbing");
  await manage(student, "pemagang", mentor);
  assert.equal((await rows("select * from pelita_directory()")).length, 5);
  await db.exec(
    "update pelita_office set lat=-6.22,lng=106.81,radius_m=80,opens='00:00',closes='23:59'",
  );
  await assert.rejects(clock(), /Khusus/);
  await as(student);
  assert.equal(
    (await rows("update pelita_office set radius_m=999 returning radius_m"))
      .length,
    0,
  );
  await assert.rejects(clock(-6.23), /radius/);
  await clock();
  const [entry] = await rows(
    "insert into pelita_entries(id,kind,title,day,details) values(gen_random_uuid(),'log','Uji',current_date,'Laporan') returning *",
  );
  await db.exec(
    "insert into pelita_entries(id,kind,title,day,details,start_time) values(gen_random_uuid(),'agenda','Rahasia',current_date,'','09:00')",
  );
  for (const who of [owner, admin, other]) {
    await as(who);
    assert.equal(
      (await rows("select * from pelita_entries")).length,
      who === other ? 0 : 1,
    );
    await assert.rejects(review(), /pembimbing/);
    await assert.rejects(evaluate(), /Akses/);
  }
  await as(mentor);
  assert.equal((await rows("select * from pelita_directory()")).length, 1);
  assert.equal((await rows("select * from pelita_entries")).length, 1);
  await review();
  await evaluate();
  await as(student);
  assert.equal((await rows("select * from pelita_evaluations"))[0].score, 95);
  await as(admin);
  await manage(student, "pemagang", null, false);
  await as(mentor);
  assert.equal((await rows("select * from pelita_attendance")).length, 0);
  await as(student);
  assert.equal((await rows("select * from pelita_entries")).length, 0);
  assert.equal((await rows("select * from pelita_attendance")).length, 0);
  await assert.rejects(clock(), /Khusus/);
});

test("Aturan presensi multi lokasi, hari kerja, bukti, dan rekap", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon;create role authenticated; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 grant usage on schema auth to authenticated;`);
  const migrate = async (file) =>
    db.exec(await readFile("supabase/migrations/" + file + ".sql", "utf8"));
  for (const file of [
    "20261224000000_pelita",
    "20261225000000_bimbingan",
    "20261226000000_roles",
  ])
    await migrate(file);
  await db.exec("update pelita_office set lat=0,lng=0,radius_m=80");
  await migrate("20261227000000_attendance");
  const [admin, ...users] = Array.from({ length: 8 }, () =>
    crypto.randomUUID(),
  );
  for (const id of [admin, ...users])
    await db.query("insert into auth.users values($1,$2,now())", [
      id,
      id + "@example.com",
    ]);
  await db.query("update profiles set role='admin' where id=$1", [admin]);
  const as = (id) => db.exec(`set role authenticated; set test.uid='${id}'`);
  const one = async (q) => (await db.query(q)).rows[0];
  await as(admin);
  assert.equal(
    (await one("select sites from pelita_office")).sites[0].radius_m,
    80,
  );
  await assert.rejects(
    db.exec("update pelita_office set sites='[]'"),
    /require_sites/,
  );
  await assert.rejects(
    db.exec("update pelita_office set sites='[{}]'"),
    /check constraint/,
  );
  await db.exec(`update pelita_office set sites='[{"name":"A","lat":0,"lng":0,"radius_m":20},{"name":"B","lat":0,"lng":0.003,"radius_m":300}]',
 weekdays=array[1+(extract(isodow from now() at time zone 'Asia/Jakarta')::integer % 7)]`);
  const photo =
    "data:image/jpeg;base64," +
    Buffer.from([255, 216, 255, ...Array(128).fill(0), 255, 217]).toString(
      "base64",
    );
  const attend = (
    mode,
    exit = false,
    lng = 0.001,
    proof = photo,
    note = "Tugas",
  ) =>
    db.query(
      "select pelita_attend($1,(now() at time zone 'Asia/Jakarta')::date,$2,$3,0,$4,10,$5)",
      [exit, mode, note, lng, proof],
    );
  await assert.rejects(attend("office"), /pemagang/);
  await as(users[0]);
  await assert.rejects(attend("office"), /hari kerja/);
  await as(admin);
  await db.exec(
    "update pelita_office set weekdays=array[1,2,3,4,5,6,7],opens='00:00',closes='23:59',grace=10,allow_wfh=true,allow_field=true",
  );
  await as(users[0]);
  await assert.rejects(attend("office", false, 0.1), /radius/);
  await assert.rejects(attend("office", false, 0, null), /selfie/);
  await assert.rejects(attend("office", false, 0, "invalid"), /Foto/);
  await attend("office");
  await assert.rejects(attend("wfh", true), /tidak sesuai/);
  await assert.rejects(attend("office", true, 1), /radius/);
  await attend("office", true, 0);
  const row = await one(
    "select *,date_trunc('minute',arrived at time zone 'Asia/Jakarta')::time>'00:10'::time expected from pelita_attendance",
  );
  assert.equal(row.arrival_gps.office, "B");
  assert.equal(row.departure_gps.office, "A");
  assert.equal(row.late, row.expected);
  assert.equal(row.departure_selfie, photo);
  for (const [i, mode] of ["wfh", "field", "leave", "sick"].entries()) {
    await as(users[i + 1]);
    const away = i >= 2;
    await assert.rejects(attend(mode, false, 1, photo, " "), /keterangan/);
    await attend(mode, false, 1, away ? null : photo);
    if (away) await assert.rejects(attend(mode, true), /tidak sesuai/);
    else await attend(mode, true, 1);
    const record = await one("select * from pelita_attendance");
    assert.equal(!!record.arrival_gps, mode === "field");
    assert.equal(!!record.arrived, !away);
    assert.equal(!!record.arrival_selfie, !away);
    await assert.rejects(attend("sick"), /sudah tercatat/);
  }
  await as(admin);
  const rec = await one(
    "select sum(days) total,count(*) filter(where present) as present from pelita_directory()",
  );
  assert.equal(Number(rec.total), 3);
  assert.equal(Number(rec.present), 3);
  const { today } = await one(
    "select array_agg(today_mode order by today_mode) today from pelita_directory() where today_mode is not null",
  );
  assert.deepEqual(today, ["field", "leave", "office", "sick", "wfh"]);
  await db.exec("update pelita_office set allow_wfh=false,allow_field=false");
  await as(users[6]);
  await assert.rejects(attend("wfh"), /dinonaktifkan/);
  await assert.rejects(attend("field"), /dinonaktifkan/);
  await assert.rejects(
    db.exec("select pelita_clock(false,0,0,1)"),
    /does not exist/,
  );
  await db.exec("set role anon");
  await assert.rejects(attend("office"), /permission denied/);
});
