import { test } from "node:test";
import assert from "node:assert/strict";
import { build, preview } from "vite";
import { chromium } from "@playwright/test";

const host = "https://pelita-test.supabase.co";
const origin = "http://127.0.0.1:4182";
let browser, server;
test.before(async () => {
  // Konfigurasi tiruan. Semua permintaan Supabase ditangani oleh Playwright.
  process.env.VITE_SUPABASE_URL = host;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  const config = {
    mode: "pages",
    logLevel: "error",
    build: { outDir: "test-results/pages" },
  };
  await build(config);
  server = await preview({
    ...config,
    preview: { host: "127.0.0.1", port: 4182, strictPort: true },
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
});
test.after(async () => {
  await browser?.close();
  await server?.close();
});
test("Build Pages memuat formulir akun dan mengarahkan konfirmasi ke /pelita/", async () => {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (res) => {
    if (res.status() >= 400) errors.push(res.url());
  });
  let redirect;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.origin === host && url.pathname === "/auth/v1/signup") {
      redirect = url.searchParams.get("redirect_to");
      return route.fulfill({
        json: { id: "test-user", email: "uji@example.org" },
      });
    }
    errors.push(url.origin);
    return route.abort();
  });
  await page.goto(origin + "/pelita/");
  await page.getByText("Masuk ke PELITA").waitFor();
  assert.equal(await page.getByText("Mode lokal").count(), 0);
  await page.getByRole("link", { name: /^Portal Pemagang/ }).tap();
  await page.getByRole("link", { name: "Daftar sebagai pemagang" }).tap();
  await page.getByLabel("Email").fill("uji@example.org");
  await page.getByLabel("Kata sandi", { exact: true }).fill("hanya-simulasi");
  await page.getByRole("button", { name: "Daftar", exact: true }).tap();
  await page.getByText(/Periksa email/).waitFor();
  assert.equal(redirect, origin + "/pelita/");
  assert.deepEqual(errors, []);
});

test("Admin menetapkan hari, toleransi dan dua radius pada peta di ponsel", async (t) => {
  const page = await browser.newPage({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
    geolocation: { latitude: -6.175, longitude: 106.827 },
    permissions: ["geolocation"],
  });
  t.after(() => page.close());
  page.setDefaultTimeout(8000);
  const user = { id: crypto.randomUUID(), email: "admin@example.org" };
  let saved;
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.hostname === "tile.openstreetmap.org")
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
      });
    if (url.origin !== host) return route.abort();
    const send = (json) => route.fulfill({ json });
    switch (url.pathname) {
      case "/auth/v1/token":
        return send({
          user,
          access_token: "test",
          refresh_token: "test",
          expires_in: 3600,
          token_type: "bearer",
        });
      case "/rest/v1/profiles":
        return send({ ...user, role: "admin", is_active: true });
      case "/rest/v1/rpc/pelita_directory":
        return send([]);
      case "/rest/v1/pelita_office":
        if (req.method() === "PATCH") {
          saved = req.postDataJSON();
          return send({ singleton: true });
        }
        return send({
          opens: null,
          closes: null,
          grace: 0,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          sites: [],
          require_selfie: true,
          enforce_radius: false,
          allow_field: true,
          allow_wfh: true,
        });
      default:
        errors.push(url.pathname);
        return route.abort();
    }
  });
  await page.goto(origin + "/pelita/");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("link", { name: /^Portal Pengelola/ }).click();
  await page.getByText("Portal Pengelola").waitFor();
  assert.equal(await page.getByText(/Daftar/).count(), 0);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill("hanya-simulasi");
  await click("Masuk");
  await click("Pengaturan");
  await click("Sen–Jum");
  await page.getByLabel("Toleransi terlambat").fill("12");
  await click("Tambah lokasi");
  await page.locator(".geoMap").click({ position: { x: 130, y: 130 } });
  const pin = page.locator(".office-pin");
  await pin.waitFor();
  const before = await page.getByLabel("Lintang").inputValue();
  const box = await pin.boundingBox();
  await page.mouse.move(box.x + 13, box.y + 13);
  await page.mouse.down();
  await page.mouse.move(box.x + 42, box.y + 54, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(
    (lat) => document.querySelector('input[min="-90"]').value !== lat,
    before,
  );
  await page.getByLabel("Radius (meter)").fill("150");
  await click("Tambah lokasi");
  await click("Gunakan lokasi saya");
  await page
    .locator(".leaflet-overlay-pane path")
    .nth(1)
    .waitFor({ state: "attached" });
  assert.equal(await pin.count(), 2);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByLabel("Batasi presensi kantor sesuai radius").check();
  await click("Simpan pengaturan");
  await page.getByText("Pengaturan tersimpan").waitFor();
  assert.equal(saved.sites[0].radius_m, 150);
  assert.equal(saved.sites[1].lat, -6.175);
  assert.equal(saved.sites[1].lng, 106.827);
  assert.equal(saved.enforce_radius, true);
  assert.equal(saved.grace, 12);
  assert.deepEqual(saved.weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(errors, []);
});

for (const [role, portal, destination] of [
  ["super_admin", "pengelola", "Dashboard admin"],
  ["admin", "pengelola", "Dashboard admin"],
  ["pembimbing", "pengelola", "Dashboard pembimbing"],
  ["pemagang", "pemagang", "Tambah logbook"],
]) {
  test(`Portal mengikuti profil ${role}, termasuk saat salah pilih dan keluar`, async (t) => {
    const page = await browser.newPage();
    t.after(() => page.close());
    page.setDefaultTimeout(6000);
    const user = { id: crypto.randomUUID(), email: "uji@example.org" };
    const errors = [];
    const requests = [];
    let active = true;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== host) return route.abort();
      const send = (json) => route.fulfill({ json });
      requests.push(url.pathname);
      switch (url.pathname) {
        case "/auth/v1/token":
          return send({
            user,
            access_token: "test",
            refresh_token: "test",
            expires_in: 3600,
            token_type: "bearer",
          });
        case "/auth/v1/logout":
          return route.fulfill({ status: 204 });
        case "/rest/v1/profiles":
          return send({ ...user, nama: "", role, is_active: active });
        case "/rest/v1/pelita_office":
          return send({ sites: [], weekdays: [1, 2, 3, 4, 5, 6, 7] });
        case "/rest/v1/pelita_entries":
        case "/rest/v1/pelita_attendance":
        case "/rest/v1/rpc/pelita_directory":
          return send([]);
        default:
          errors.push(url.pathname);
          return route.abort();
      }
    });
    const wrong = portal === "pengelola" ? "pemagang" : "pengelola";
    const base = origin + "/pelita/";
    await page.goto(base + "?portal=" + wrong + "&daftar=1");
    if (wrong === "pemagang")
      await page.getByRole("link", { name: "Masuk", exact: true }).click();
    else await page.getByText("Portal Pengelola").waitFor();
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Kata sandi", { exact: true }).fill("hanya-simulasi");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await page.getByText("Akses tidak sesuai").waitFor();
    assert.deepEqual(requests, ["/auth/v1/token", "/rest/v1/profiles"]);
    assert.equal(await page.locator("nav").count(), 0);
    await page
      .getByRole("link", {
        name:
          portal === "pemagang"
            ? "Buka Portal Pemagang"
            : "Buka Portal Pengelola",
      })
      .click();
    await page.getByText(destination, { exact: true }).waitFor();
    assert.equal(page.url(), base + "?portal=" + portal);
    assert.equal(
      await page
        .getByRole("button", { name: "Pengaturan", exact: true })
        .count(),
      role === "admin" || role === "super_admin" ? 1 : 0,
    );
    assert.equal(
      await page.getByRole("button", { name: "Undangan", exact: true }).count(),
      role === "pembimbing" ? 1 : 0,
    );
    // Sesi tersedia ketika kembali dari tautan konfirmasi atau membuka alamat utama.
    await page.goto(base);
    await page.getByText(destination, { exact: true }).waitFor();
    active = false;
    await page.goto(base + "?portal=" + portal);
    await page.getByText("Akun dinonaktifkan").waitFor();
    assert.equal(await page.locator("nav").count(), 0);
    await page.getByRole("button", { name: "Keluar" }).click();
    await page.getByText("Masuk ke PELITA").waitFor();
    assert.equal(page.url(), base);
    assert.deepEqual(errors, []);
  });
}

test("Tautan lama tetap berlaku dan pengelola tidak bisa mendaftar lewat URL", async (t) => {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const base = origin + "/pelita/?portal=";
  for (const portal of ["admin", "pengelola"]) {
    await page.goto(base + portal + "&daftar=1");
    await page.getByRole("heading", { name: "Portal Pengelola" }).waitFor();
    assert.equal(await page.getByText(/Daftar/).count(), 0);
  }
  await page.goto(base + "magang");
  await page.getByRole("heading", { name: "Portal Pemagang" }).waitFor();
  await page.getByRole("link", { name: "Daftar sebagai pemagang" }).click();
  await page.getByRole("button", { name: "Daftar", exact: true }).waitFor();
  assert.equal(page.url(), base + "pemagang&daftar=1");
});
