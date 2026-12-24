import { test } from "node:test";
import assert from "node:assert/strict";
import { build, preview } from "vite";
import { chromium } from "@playwright/test";

test("Build Pages memuat formulir akun dan mengarahkan konfirmasi ke /pelita/", async (t) => {
  // Konfigurasi tiruan. Semua permintaan Supabase ditangani oleh Playwright.
  const host = "https://pelita-test.supabase.co";
  process.env.VITE_SUPABASE_URL = host;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  const config = {
    mode: "pages",
    logLevel: "error",
    build: { outDir: "test-results/pages" },
  };
  await build(config);
  const server = await preview({
    ...config,
    preview: { host: "127.0.0.1", port: 4182, strictPort: true },
  });
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  const origin = "http://127.0.0.1:4182";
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
  await page.getByText("Belum punya akun? Daftar").tap();
  await page.getByLabel("Email").fill("uji@example.org");
  await page.getByLabel("Kata sandi").fill("hanya-simulasi");
  await page.getByRole("button", { name: "Daftar", exact: true }).tap();
  await page.getByText(/Periksa email/).waitFor();
  assert.equal(redirect, origin + "/pelita/");
  assert.deepEqual(errors, []);
});
