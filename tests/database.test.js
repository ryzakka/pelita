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
   create table auth.users (id uuid primary key);
   insert into auth.users values ('${alice}'), ('${bob}');
   create function auth.uid() returns uuid language sql stable as
     $$ select current_setting('test.uid')::uuid $$;
   grant usage on schema auth to authenticated;
 `);
  await db.exec(
    await readFile("supabase/migrations/20261224000000_pelita.sql", "utf8"),
  );
  await db.exec(`set role authenticated; set test.uid = '${alice}'`);
  const clock = (out) => db.query("select public.pelita_clock($1)", [out]);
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
  await db.exec("set role anon");
  await assert.rejects(clock(false), /permission denied/);
  await assert.rejects(rows("pelita_entries"), /permission denied/);
});
