import { test, expect } from "@playwright/test";
const button = (page, name) => page.getByRole("button", { name, exact: true });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(button(page, "Tambah logbook")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("logbook dengan foto tersimpan, bisa diedit dan dihapus", async ({
  page,
}) => {
  await button(page, "Tambah logbook").click();
  await page.getByLabel("Judul kegiatan").fill("Pengujian PELITA");
  await page.getByLabel("Rincian kegiatan").fill("Memeriksa tampilan ponsel");
  const png = await page.locator(".hero").screenshot();
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "bukti.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Dokumentasi kegiatan")).toBeVisible();
  await button(page, "Simpan").click();
  await expect(page.getByText("Pengujian PELITA")).toBeVisible();
  await page.reload();
  await button(page, "Logbook").click();
  await page.getByText("Pengujian PELITA").click();
  await expect(page.getByAltText("Dokumentasi kegiatan")).toHaveAttribute(
    "src",
    /^data:image\/jpeg;base64,/,
  );
  await page.getByLabel("Judul kegiatan").fill("Tes selesai");
  await button(page, "Simpan").click();
  await page.getByText("Tes selesai").click();
  await button(page, "Hapus").click();
  await button(page, "Ya, hapus").click();
  await expect(page.getByText("Belum ada logbook")).toBeVisible();
});

test("presensi masuk dan pulang satu kali, ada riwayat", async ({ page }) => {
  await page.context().grantPermissions(["geolocation"]);
  await page
    .context()
    .setGeolocation({ latitude: -6.221, longitude: 106.82, accuracy: 10 });
  await button(page, "Presensi masuk").click();
  await button(page, "Batal").click();
  for (const action of ["masuk", "pulang"]) {
    await button(page, "Presensi " + action).click();
    await button(page, "Konfirmasi").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText("Presensi tercatat");
    await page.reload();
  }
  await button(page, "Presensi").click();
  await expect(page.getByText("Presensi selesai")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: /Lokasi / }).click();
  await expect(page.getByText(/-6.22100, 106.82000/)).toHaveCount(2);
  await button(page, "Tutup").click();
  for (const i of [1, 2])
    await expect(page.locator("td").nth(i)).toHaveText(/^\d\d:\d\d$/);
});

test("agenda mengikuti tanggal dan perubahan jam", async ({ page }) => {
  await button(page, "Jadwal").click();
  await button(page, "Minggu berikutnya").click();
  await button(page, "Tambah jadwal").click();
  await page.getByLabel("Judul kegiatan").fill("Evaluasi");
  await page.getByLabel("Waktu (WIB)").fill("10:45");
  await button(page, "Simpan").click();
  await page.getByText("Evaluasi").click();
  await page.getByLabel("Waktu (WIB)").fill("09:15");
  await button(page, "Simpan").click();
  await expect(page.getByText("09:15")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Belum ada agenda hari ini")).toBeVisible();
  await button(page, "Minggu berikutnya").click();
  await expect(page.getByText("Evaluasi")).toBeVisible();
  await page.getByText("Evaluasi").click();
  await button(page, "Hapus").click();
  await button(page, "Ya, hapus").click();
  await expect(
    page.getByText("Belum ada agenda", { exact: true }),
  ).toBeVisible();
});

test("penolakan lokasi tidak mencatat presensi", async ({ page }) => {
  await page.context().grantPermissions([]);
  await button(page, "Presensi masuk").click();
  await button(page, "Konfirmasi").click();
  await expect(page.getByRole("alert")).toContainText("Izin lokasi ditolak");
  await button(page, "Batal").click();
  await button(page, "Presensi").click();
  await expect(page.getByText("Belum ada presensi.")).toBeVisible();
});
test("PDF berisi logbook dengan foto", async ({ page }) => {
  const png = await page.locator(".hero").screenshot();
  await button(page, "Tambah logbook").click();
  await page.getByLabel("Judul kegiatan").fill("Kegiatan pertama");
  await page.getByLabel("Rincian kegiatan").fill("Catatan laporan");
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "bukti.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Dokumentasi kegiatan")).toBeVisible();
  await button(page, "Simpan").click();
  await expect(page.getByText("Kegiatan pertama")).toBeVisible();
  await button(page, "Ekspor PDF").click();
  await page.getByLabel("Sertakan foto kegiatan").check();
  const file = page.waitForEvent("download", { timeout: 12000 });
  await button(page, "Unduh PDF").click();
  const download = await file;
  expect(download.suggestedFilename()).toMatch(/^PELITA-.*pdf$/);
  const bytes = await (
    await import("node:fs/promises")
  ).readFile(await download.path());
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.includes(Buffer.from("/Subtype /Image"))).toBeTruthy();
});

for (const [key, title] of [
  ["leave", "Izin"],
  ["sick", "Sakit"],
]) {
  test(title + " tanpa kamera dan GPS", async ({ page }) => {
    await page.context().grantPermissions([]);
    await button(page, "Presensi masuk").click();
    await page.getByLabel("Jenis kehadiran").selectOption(key);
    await expect(button(page, "Buka kamera")).toHaveCount(0);
    await expect(button(page, "Cek posisi saya")).toHaveCount(0);
    await button(page, "Konfirmasi").click();
    await expect(page.getByRole("alert")).toContainText("keterangan");
    await page.getByLabel("Keterangan").fill("Keperluan pribadi");
    await button(page, "Konfirmasi").click();
    await expect(page.getByText(title + " tercatat")).toBeVisible();
    await page.reload();
    await button(page, "Presensi").click();
    await expect(button(page, "Presensi pulang")).toHaveCount(0);
    await page.getByRole("button", { name: /Detail / }).click();
    await expect(page.getByText("Keperluan pribadi")).toBeVisible();
  });
}

test("WFH menyimpan selfie kamera dan tidak meminta lokasi", async ({
  page,
}) => {
  await page.context().grantPermissions(["camera"]);
  await button(page, "Presensi masuk").click();
  await page.getByLabel("Jenis kehadiran").selectOption("wfh");
  await page.getByLabel("Keterangan").fill("Siapkan dokumentasi");
  await expect(button(page, "Cek posisi saya")).toHaveCount(0);
  await button(page, "Buka kamera").click();
  await button(page, "Ambil foto").click();
  await expect(page.getByAltText("Pratinjau selfie")).toBeVisible();
  await button(page, "Konfirmasi").click();
  await button(page, "Presensi pulang").click();
  await expect(page.getByLabel("Jenis kehadiran")).toHaveCount(0);
  await button(page, "Konfirmasi").click();
  await expect(page.getByText("Presensi selesai")).toBeVisible();
  await button(page, "Presensi").click();
  await page.getByRole("button", { name: /Detail / }).click();
  await expect(page.getByAltText("Selfie Masuk")).toBeVisible();
});

test("Dinas luar menampilkan titik pada peta dan GPS", async ({ page }) => {
  await page.context().grantPermissions(["geolocation"]);
  await page
    .context()
    .setGeolocation({ latitude: -6.2, longitude: 106.8, accuracy: 5 });
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await button(page, "Presensi masuk").click();
  await page.getByLabel("Jenis kehadiran").selectOption("field");
  await page.getByLabel("Keterangan").fill("Pendataan");
  await button(page, "Cek posisi saya").click();
  await expect(page.locator(".leaflet-overlay-pane path")).toHaveCount(1);
  await expect(page.getByText(/Peta dasar gagal/)).toBeVisible();
  await button(page, "Konfirmasi").click();
  await expect(page.getByText(/Presensi hari ini · Dinas luar/)).toBeVisible();
});
