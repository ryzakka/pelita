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
