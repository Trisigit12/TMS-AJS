# Changelog

Catatan setiap pekerjaan, terbaru di atas. Setiap entri menyebut: apa yang dikerjakan, keputusan penting,
batasan yang diketahui, dan item yang dilempar ke `BACKLOG.md`.

## Fase 2: Operasional (2026-12-06/07) - menunggu uji Owner

### Ditambahkan
- **Multidrop per titik** (`trip_stops`): nama, alamat, kontak, muatan, berat, urutan, status (Menunggu/Tiba/Terkirim/Gagal), waktu tiba/selesai, nama penerima. Titik bisa diisi saat membuat trip di kalkulator atau dilengkapi di detail trip; urutan bisa digeser.
- **Halaman detail trip** `/trips/[id]`: ringkasan, titik drop, galeri foto POD, jejak aktivitas, penugasan, uang jalan, biaya dan margin.
- **Dispatch board** `/dispatch`: 4 kolom (Perlu Penugasan, Siap Jalan, Dalam Perjalanan, Selesai 3 hari), filter tanggal, penanda trip terlambat.
- **Dialog penugasan unit & driver**: peringatan bentrok (unit/driver sudah dipakai trip lain di tanggal sama), peringatan STNK/KIR/SIM habis atau kurang dari 30 hari, unit status Perawatan.
- **Driver app (PWA)** `/driver`: daftar tugas, mulai perjalanan, Tiba/Selesai/Gagal per titik, navigasi Google Maps, telepon penerima, foto muatan, foto POD dari kamera (dikompres ke 1600px JPEG), konfirmasi terima uang jalan, selesaikan trip. Bisa dipasang ke layar utama (manifest, ikon, service worker). Lokasi GPS dicatat opsional saat tiba/selesai/foto.
- **Foto POD**: bucket Supabase Storage private `pod`, tampil lewat signed URL 1 jam. Wajib foto POD per titik sebelum "Selesai Kirim" (parameter `require_pod_photo`, bisa dimatikan Owner).
- **Pencairan uang jalan**: Operational mengajukan, Owner menyetujui/menolak, Owner/Operational mencairkan (tunai/transfer + referensi), driver konfirmasi menerima, settlement dengan input aktual BBM/tol/lain-lain dan selisih otomatis (sisa dikembalikan atau kurang dibayar). Halaman `/uang-jalan` dengan ringkasan dan tab status.
- **Jejak aktivitas** (`trip_events`) otomatis lewat trigger database: perubahan status, penugasan, titik, uang jalan.
- **Logo AJS** (PNG transparan 4x dari file asli) di login, sidebar, header mobile, banner dashboard, driver app; ikon PWA dan favicon dibuat dari emblem AJ.
- **Dashboard**: kartu "perlu tindakan" (trip belum ditugaskan, trip aktif, uang jalan menunggu persetujuan, belum settlement).
- `trips.calc_input` menyimpan input mentah kalkulator, supaya trip nanti bisa dihitung ulang tanpa menebak.

### Diubah
- Daftar trip: klik baris membuka halaman detail (modal lama dihapus). Kolom Unit/Driver dan progres Drop.
- Login: driver otomatis diarahkan ke `/driver`; staf ke `/dashboard`.
- Middleware tidak lagi mengalihkan manifest, service worker, dan ikon ke /login.

### Diperbaiki (keamanan)
- **Kebocoran Fase 1**: policy `trips_select_driver` memberi driver akses baca ke baris trip penuh (harga jual, margin) lewat API. Dihapus; driver kini membaca tugas hanya lewat fungsi `driver_my_trips()` yang tidak memuat biaya.
- Semua transisi uang jalan dan aksi driver lewat fungsi RPC `security definer` yang memeriksa ulang role dan status di database. Tabel `allowances` tidak punya policy tulis langsung.

### Keputusan desain
- Owner satu-satunya yang boleh menyetujui uang jalan (pemisahan tugas dengan Operational yang mengajukan dan mencairkan).
- Trip yang punya uang jalan tidak bisa dihapus (FK restrict); gunakan status Dibatalkan.
- Satu trip hanya satu uang jalan aktif (unique index parsial); yang ditolak bisa diajukan ulang.
- Driver terkunci saat uang jalan sudah diajukan, supaya uang tidak nyasar ke driver yang salah.
- Offline: aplikasi driver bisa dibuka dan menampilkan tugas terakhir; semua aksi dan upload butuh sinyal.

### Batasan yang diketahui
- Jumlah titik yang diubah setelah trip dibuat TIDAK menghitung ulang fee multidrop dan biaya (hanya peringatan). Lihat BACKLOG B-01.
- Penugasan unit tidak menghitung ulang biaya sewa jika tarif unit berbeda dari estimasi. Lihat BACKLOG B-02.
- Akun pengguna baru masih dibuat lewat Supabase Dashboard. Lihat BACKLOG B-03.
- Belum ada antrian offline untuk aksi dan foto. Lihat BACKLOG B-04.
- Diverifikasi: test kalkulasi, typecheck, production build, sintaks SQL. BELUM diuji: jalan end-to-end di Supabase sungguhan dan di HP fisik (menunggu uji Owner).

### Migrasi database
- `supabase/003_phase2.sql` (jalankan sekali, aman diulang).

## Fase 1: Fondasi (2026-12-06) - selesai, diuji Owner
- Next.js 14 + TypeScript + Tailwind + Supabase (Postgres, Auth, RLS).
- Login, 4 role (Owner, Operational, Marketing, Driver), user pertama otomatis Owner.
- Master data: customer, vendor, tipe armada (7 tipe), unit sewa, driver, tarif tol, rute, parameter biaya.
- Kalkulator uang jalan (BBM, tol, makan, inap, fee multidrop, parkir), biaya sewa/gaji/perawatan/overhead, margin dan harga saran, PPN dan PPh 23.
- Daftar trip, dashboard bulanan, test kalkulasi.
- Migrasi: `001_schema.sql`, `002_seed.sql` (angka seed adalah estimasi, wajib diverifikasi).
