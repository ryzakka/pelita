# PELITA

**Pelaporan Informasi Tugas dan Aktivitas** adalah buku saku magang berbasis web, dibuat dengan React dan Vite. Antarmukanya berbahasa Indonesia dan menggunakan zona waktu WIB.

- **Beranda** menampilkan status kehadiran hari ini, tiga logbook terbaru, dan agenda harian.
- **Logbook** menyimpan tanggal, judul, rincian, dan satu foto opsional per kegiatan. Klik catatan untuk mengedit atau menghapusnya.
- **Presensi** mencatat satu pasang masuk dan pulang per hari kalender WIB, disertai konfirmasi dan riwayat pribadi. Belum mendukung giliran kerja lintas tengah malam.
- **Jadwal** menampilkan agenda pribadi per tanggal. Gunakan panah untuk berpindah minggu, lalu pilih tanggal untuk menambah atau mengubah agenda.

## Menjalankan aplikasi

Gunakan Node.js 24 dan npm. Dari direktori proyek, jalankan

```sh
npm ci
npm run dev
```

Buka alamat yang ditampilkan Vite. Tanpa konfigurasi Supabase lengkap, aplikasi berjalan dalam **mode lokal** di IndexedDB. Gunakan data percobaan di perangkat pribadi. Penyimpanan terikat pada browser dan origin (termasuk port). Menghapus data situs akan menghapus catatan. Waktu lokal bergantung pada jam perangkat.

## Mengaktifkan Supabase

1. Di proyek Supabase tujuan, jalankan isi [migrasi](supabase/migrations/20261224000000_pelita.sql) sekali di SQL Editor. Migrasi membuat dua tabel, kebijakan Row Level Security, dan fungsi presensi dengan waktu server.
2. Aktifkan autentikasi email/kata sandi. Atur Site URL di Authentication sesuai URL aplikasi untuk konfirmasi email.
3. Salin `.env.example` ke `.env.local`. Periksa `VITE_SUPABASE_URL` dan isi `VITE_SUPABASE_PUBLISHABLE_KEY` dari Project Settings → API Keys. Gunakan **publishable key**. Semua variabel VITE_ dapat dibaca pengguna aplikasi. Jangan gunakan secret key atau service_role.
4. Mulai ulang Vite. Untuk hosting statis, tetapkan kedua variabel sebelum build. Pastikan formulir masuk muncul, buat akun, konfirmasi email jika diminta, lalu masuk. Uji satu catatan dengan dua akun berbeda untuk memeriksa isolasi data.

Data lokal tidak otomatis dipindahkan ke akun. Setiap akun hanya mengelola data sendiri. Belum ada peran pembimbing atau verifikasi lokasi. Foto dikompresi di browser menjadi JPEG dengan sisi terpanjang 1.200 piksel, lalu disimpan di kolom privat logbook (maksimal 1.500.000 karakter data URL). Foto daring dimuat ketika catatan dibuka. Gunakan foto yang diizinkan oleh tempat magang.

## Validasi dan build

```sh
npx playwright install chromium
npm test
npm run build
npm run preview
```

Jika Chromium sudah tersedia di Linux, lewati instalasi browser dan jalankan `CHROMIUM_PATH=/usr/bin/chromium npm test`. Pengujian menggunakan PostgreSQL lokal (PGlite) dengan simulasi identitas Supabase dan Playwright dalam mode lokal pada port 5181. Pengujian tidak menyentuh proyek Supabase daring. Hasil build statis tersedia dalam direktori `dist/`.
