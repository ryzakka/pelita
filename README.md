# PELITA

**Pelaporan Informasi Tugas dan Aktivitas** adalah buku saku magang berbasis web, dibuat dengan React dan Vite. Antarmukanya berbahasa Indonesia dan menggunakan zona waktu WIB.

- **Beranda** menampilkan status kehadiran hari ini, tiga logbook terbaru, dan agenda harian.
- **Logbook** menyimpan tanggal, judul, rincian, dan satu foto opsional per kegiatan. Klik catatan untuk mengedit atau menghapusnya sebelum disetujui.
- **Presensi** mencatat satu jenis kehadiran per hari kerja WIB dengan konfirmasi dan riwayat pribadi. Belum mendukung giliran kerja lintas tengah malam.
- **Jadwal** menampilkan agenda pribadi per tanggal. Gunakan panah untuk berpindah minggu, lalu pilih tanggal untuk menambah atau mengubah agenda.

## Menjalankan aplikasi

Gunakan Node.js 24 dan npm. Dari direktori proyek, jalankan

```sh
npm ci
npm run dev
```

Buka alamat yang ditampilkan Vite. Tanpa kedua variabel Supabase, aplikasi berjalan dalam **mode lokal** di IndexedDB. Gunakan data percobaan di perangkat pribadi. Penyimpanan terikat pada browser dan origin (termasuk port). Menghapus data situs akan menghapus catatan. Waktu lokal bergantung pada jam perangkat.

## Mengaktifkan Supabase

1. Jalankan [skema dasar](supabase/migrations/20261224000000_pelita.sql), [bimbingan dan GPS](supabase/migrations/20261225000000_bimbingan.sql), [peran dan profil](supabase/migrations/20261226000000_roles.sql), lalu [aturan presensi](supabase/migrations/20261227000000_attendance.sql) secara berurutan melalui SQL Editor. Pada instalasi lama cukup jalankan migrasi yang belum diterapkan. Pastikan penetapan kembali pembimbing lama sebelum membuka akses karena setiap profil awal menjadi pemagang.
2. Aktifkan autentikasi email/kata sandi. Atur Site URL di Authentication sesuai URL aplikasi untuk konfirmasi email.
3. Salin `.env.example` ke `.env.local`. Periksa `VITE_SUPABASE_URL` dan isi `VITE_SUPABASE_PUBLISHABLE_KEY` dari Project Settings → API Keys. Gunakan **publishable key**. Semua variabel VITE_ dapat dibaca pengguna aplikasi. Jangan gunakan secret key atau service_role.
4. Mulai ulang Vite. Untuk hosting statis, tetapkan kedua variabel sebelum build. Pastikan formulir masuk muncul, buat akun, konfirmasi email jika diminta, lalu masuk. Uji satu catatan dengan dua akun berbeda untuk memeriksa isolasi data.

Data lokal tidak otomatis dipindahkan ke akun. Foto dikompresi di browser menjadi JPEG dengan sisi terpanjang 1.200 piksel, lalu disimpan di kolom privat logbook (maksimal 1.500.000 karakter data URL). Foto daring dimuat saat membuka catatan atau mengekspor PDF dengan foto. Gunakan foto yang diizinkan oleh tempat magang.

## Akun dan peran

Di halaman awal versi Supabase, pilih jalur masuk sesuai akun.

- [Portal Pemagang](https://ryzakka.github.io/pelita/?portal=pemagang) untuk login dan pendaftaran mandiri pemagang.
- [Portal Pengelola](https://ryzakka.github.io/pelita/?portal=pengelola) untuk login pembimbing, admin, dan super admin. Tidak ada pendaftaran mandiri di portal ini. Setelah verifikasi email, admin dapat menetapkan pembimbing dan super admin dapat menetapkan admin.

Tautan lama `?portal=magang` membuka Portal Pemagang dan `?portal=admin` membuka Portal Pengelola. Pembimbing yang memakai tautan magang lama dapat berpindah ke Portal Pengelola setelah masuk.

Jika salah memilih, gunakan tombol untuk melanjutkan ke portal yang sesuai atau keluar untuk berganti akun. PELITA memeriksa profil aktif dari Supabase sebelum membuka dashboard. Parameter URL hanya menentukan tampilan masuk. Sesi yang sudah aktif tetap dapat membuka dashboard dari alamat utama.

Setiap akun baru memperoleh peran **Pemagang** melalui trigger Supabase. Pemilik instalasi baru perlu menetapkan satu super admin melalui SQL Editor dengan ID akun yang telah diverifikasi di Authentication. Periksa identitas pemilik terlebih dahulu. Ganti placeholder berikut dengan UUID milik akun tersebut.

```sql
update public.profiles p set role = 'super_admin'
from auth.users u
where u.id = p.id and u.email_confirmed_at is not null
and u.id = '<UUID_PEMILIK>' and p.is_active
and not exists(select 1 from public.profiles where role = 'super_admin')
returning p.id,p.role;
```

- **Super admin** memiliki akses admin dan dapat mengangkat atau menurunkan admin lain. Hanya ada satu super admin. Akunnya tidak bisa dinonaktifkan atau diganti perannya melalui aplikasi.
- **Admin** membuka **Pengguna** untuk mengelola akun pemagang dan pembimbing, termasuk divisi, periode penempatan, status aktif, dan penugasan pembimbing. Gunakan email terverifikasi untuk pemberian peran khusus. Mengganti peran atau menonaktifkan akun memutus penugasan terkait. Admin memantau logbook, foto, presensi GPS, serta evaluasi pemagang dan dapat mengunduh rekap PDF seluruh periode lewat **Pemagang**.
- **Pembimbing** hanya dapat meninjau pemagang aktif yang terhubung. Buka **Pemagang**, pilih satu akun, tinjau logbook, lihat presensi, ekspor PDF, atau perbarui nilai 0–100 beserta evaluasi. Satu evaluasi terkini disimpan untuk setiap pasangan pembimbing dan pemagang.
- **Pemagang** mengelola logbook, presensi, dan jadwal pribadi. Buka **Akun saya** untuk mengedit nama dan instansi. Buka **Bimbingan** untuk membaca evaluasi dan melihat pembimbing yang ditetapkan.

Supabase memeriksa hak akses di server untuk setiap operasi. Penonaktifan membatasi akses data aplikasi, tanpa menghapus akun Auth. Muat ulang halaman setelah perubahan peran agar menu diperbarui segera.

## Bimbingan dan persetujuan

Admin dapat memilih pembimbing di **Pengguna → akun pemagang → Pembimbing**. Pilihan lain adalah menghubungkan akun dengan kode undangan.

1. **Pembimbing** membuka **Undangan → Tampilkan kode undangan**, lalu membagikan email dan kode secara pribadi. Ganti kode untuk menghentikan penggunaan kode lama. Hubungan yang sudah aktif tidak terputus saat kode diganti.
2. **Pemagang** membuka **Bimbingan**, memasukkan email dan kode yang telah dikonfirmasi langsung dengan pembimbing, lalu menyetujui akses. Satu pemagang dapat terhubung ke satu pembimbing pada satu waktu. Pembimbing dapat mendampingi beberapa pemagang.
3. Pembimbing menekan tombol segarkan, memilih pemagang, lalu membuka logbook untuk **Setujui** atau **Minta revisi** dengan catatan. Semua logbook pemagang terhubung otomatis tersedia untuk ditinjau, termasuk catatan lama. Jadwal pribadi tidak dibagikan.
4. Pemagang membuka **Logbook** untuk melihat status dan memilih **Kirim ulang** setelah memperbaiki catatan. Perubahan membatalkan versi sebelumnya sehingga keputusan yang memakai versi lama akan ditolak. Setelah disetujui, pemagang tidak bisa mengedit atau menghapus catatan.
5. Pilih **Putuskan akses** atau **Akhiri bimbingan** untuk menghentikan akses selanjutnya. Tinjauan lama tetap tersimpan. Salinan yang sudah dimuat atau diunduh tidak dapat ditarik kembali.

## Pengaturan presensi

Admin dan super admin membuka **Pengaturan**. Aturan berlaku untuk seluruh pemagang. Periode penempatan di profil bersifat informatif.

1. Pilih **Sen–Jum**, **Sen–Sab**, **Setiap hari**, atau ketuk hari satu per satu. Hari berwarna hijau menerima presensi. Awalnya semua hari aktif. Masukkan kedua jam dalam WIB atau kosongkan keduanya untuk mematikan penanda terlambat dan pulang awal. Toleransi masuk berkisar 0–240 menit, awalnya 0. Misalnya dengan jam masuk 08.00 dan toleransi 10 menit, status terlambat dimulai pukul 08.11 WIB.
2. Tekan **Tambah lokasi**, isi nama, lalu ketuk peta, geser pin, isi koordinat, atau pilih **Gunakan lokasi saya** saat berada di kantor. Tentukan radius dalam meter untuk tiap lokasi. Nilai awal pada formulir adalah 100 m. Ulangi untuk kantor lain, hingga 50 titik. Aktifkan **Batasi presensi kantor sesuai radius** untuk mewajibkan posisi di dalam salah satu lingkaran saat masuk dan pulang. Migrasi mempertahankan titik dan pembatasan lama jika ada.
3. Tentukan apakah selfie wajib serta apakah WFH dan dinas luar boleh dipilih sendiri. Pada instalasi baru ketiganya aktif. Untuk kantor dengan pembatasan radius sebelum migrasi, WFH dan dinas luar perlu diaktifkan secara eksplisit. Tekan **Simpan pengaturan** dan konfirmasi.

## Presensi dan privasi

Buka **Presensi masuk**, pilih jenis kehadiran dan konfirmasi. PELITA mencatat laporan pemagang secara langsung. Pengajuan izin dan sakit tidak melalui persetujuan. Supabase memeriksa aturan dan waktu WIB di server. Presensi pulang mengikuti jenis saat masuk pada tanggal yang sama.

| Jenis | GPS | Keterangan | Selfie masuk dan pulang |
| --- | --- | --- | --- |
| Kantor | Wajib, mengikuti aturan radius | Tidak perlu | Sesuai pengaturan |
| WFH | Tidak diminta | Kegiatan | Sesuai pengaturan |
| Dinas luar | Wajib, bebas radius | Kegiatan | Sesuai pengaturan |
| Izin atau sakit | Tidak diminta | Alasan singkat tanpa rincian medis | Tidak perlu, tanpa presensi pulang |

- Gunakan HTTPS atau localhost serta izinkan akses kamera atau lokasi sesuai kebutuhan. **Cek posisi saya** menampilkan pratinjau. Koordinat dan akurasi diambil ulang saat konfirmasi. Jika radius bertumpang tindih, sistem memilih titik terdekat di antara kantor yang mencakup posisi tersebut. Peta Leaflet memuat gambar wilayah yang ditampilkan dari OpenStreetMap melalui browser. GPS dan perhitungan jarak tetap berfungsi bila gambar gagal dimuat.
- **Buka kamera → Ambil foto** mengambil selfie JPEG dengan sisi terpanjang 640 piksel. Periksa pratinjau sebelum mengirim. Pemilik, admin, dan pembimbing terhubung dapat membuka detail presensi termasuk selfie, keterangan, serta lokasi yang dicatat. Aplikasi tidak melacak di latar belakang, mengenali wajah, atau memverifikasi keaslian GPS perangkat.
- Izin dan sakit muncul di riwayat dan tidak dihitung sebagai hari hadir. Daftar pemagang menunjukkan jenis kehadiran hari ini.
- Tekan **PDF** di bagian atas halaman pribadi atau pada logbook pemagang dalam dashboard pembimbing. Pilih periode dan, bila perlu, sertakan foto (maksimal 30 logbook per ekspor dengan foto). PDF memuat email, rincian logbook, keputusan, catatan, jenis dan jam presensi serta status ketersediaan GPS. Koordinat, selfie dan alasan ketidakhadiran tidak disertakan. Simpan berkas secara pribadi.
- Mode lokal mendukung GPS, selfie opsional dan PDF. Pengaturan kantor memerlukan akun admin daring. Bimbingan memerlukan dua akun daring.

## Validasi dan build

```sh
npx playwright install chromium
npm test
npm run build
npm run preview
```

Jika Chromium sudah tersedia di Linux, lewati instalasi browser dan jalankan `CHROMIUM_PATH=/usr/bin/chromium npm test`. Pengujian menggunakan PostgreSQL lokal (PGlite) dengan simulasi identitas Supabase dan Playwright dalam mode lokal pada port 5181. Pengujian tidak menyentuh proyek Supabase daring. Hasil build statis tersedia dalam direktori `dist/`.

## GitHub Pages

Alamat PELITA adalah [ryzakka.github.io/pelita](https://ryzakka.github.io/pelita/). GitHub Pages menyajikan direktori utama cabang `gh-pages`. Push kode sumber ke `main` saja tidak memperbarui situs.

- Untuk demo perangkat tanpa Supabase, jalankan `npm run build:demo` lalu `npm run preview -- --mode demo`. Demo meminta persetujuan sebelum memakai penyimpanan lokal.
- Untuk versi akun, ikuti langkah Supabase di atas. Tambahkan `https://ryzakka.github.io/pelita/` ke **Authentication → URL Configuration → Redirect URLs**. Pertahankan URL lain yang masih dipakai. Gunakan publishable key berawalan `sb_publishable_`.
- Jalankan `npm run build:pages` lalu `npm run preview -- --mode pages` untuk menguji hasil build di jalur `/pelita/`. Build ini berhenti jika konfigurasi tidak lengkap.
- Dari checkout bersih dengan akses tulis ke origin, jalankan `npm run deploy:pages` (memerlukan Bash dan Git). Perintah ini membuat build versi akun dan mengirim isi `dist/` ke cabang `gh-pages` yang sudah ada. Periksa status **pages build and deployment** di GitHub Actions sebelum menguji URL di HP.

Pengujian GitHub Pages dalam `npm test` memakai respons tiruan untuk memeriksa pilihan portal, akses sesuai peran, pendaftaran akun, dan URL konfirmasi. Uji koneksi ke proyek asli secara terpisah.
