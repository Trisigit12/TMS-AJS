# Backlog Upgrade

Daftar ide dan perbaikan agar TMS terus tumbuh dan fiturnya tetap up to date,
**tanpa mengganggu roadmap 4 fase** (`ROADMAP.md`).

## Aturan
1. Ide baru masuk ke sini dengan ID `B-xx`. Tidak langsung dikerjakan.
2. Setiap item punya: nilai bisnis, usaha (S/M/L), dan fase target.
3. Item dengan fase target "Fase N" dikerjakan bersama fase itu, jika tidak menambah cakupan secara signifikan.
4. Item "Antara fase" adalah perbaikan kecil yang boleh dirilis kapan saja tanpa menggeser roadmap.
5. Item yang akan mengubah cakupan fase harus disetujui Owner dulu.
6. Setiap kali item dikerjakan, pindahkan ke bagian Selesai dan catat di `CHANGELOG.md`.

Usaha: S = kurang dari setengah hari, M = 1-2 hari, L = lebih dari 2 hari.

## Prioritas tinggi (dari temuan Fase 2)

| ID | Item | Nilai | Usaha | Target |
|---|---|---|---|---|
| B-01 | Edit trip dan hitung ulang biaya (pakai `calc_input` yang sudah disimpan): jumlah titik, unit, tarif berubah | Margin akurat saat rencana berubah | M | Antara fase |
| B-02 | Hitung ulang biaya sewa saat unit ditugaskan (tarif unit vs estimasi) | Margin akurat | S | Antara fase |
| B-03 | Undang pengguna dari dalam aplikasi (buat akun driver/staf tanpa buka Supabase). Butuh service role key di server route | Hilangkan langkah manual | M | Antara fase |
| B-04 | Antrian offline (IndexedDB) untuk update titik dan upload foto, sinkron otomatis saat sinyal kembali | Driver di area blank spot | L | Fase 4 |
| B-05 | Impor master data dari CSV/Excel (customer, rute, tarif tol, unit, driver) | Percepat input awal | M | Antara fase |
| B-06 | Verifikasi tarif tol dan jarak rute dengan data aktual setelah rekap settlement terkumpul | Estimasi makin akurat | S | Fase 4 (rekap aktual) |

## Operasional

| ID | Item | Nilai | Usaha | Target |
|---|---|---|---|---|
| B-10 | Watermark foto POD (tanggal, jam, no. trip, GPS) | Anti-klaim dan bukti kuat | S | Antara fase |
| B-11 | Tanda tangan digital penerima di layar HP | POD resmi tanpa kertas | M | Fase 3 |
| B-12 | Surat jalan / e-POD PDF otomatis per trip dari foto dan data titik | Lampiran invoice | M | Fase 3 |
| B-13 | Klaim biaya driver saat jalan (tol, BBM, parkir) dengan foto struk, jadi dasar settlement | Settlement cepat dan akurat | M | Fase 4 |
| B-14 | Top-up uang jalan (tambahan saat darurat) dan ambang persetujuan otomatis (di bawah Rp X tanpa Owner) | Fleksibel di lapangan | M | Antara fase |
| B-15 | Widget kedaluwarsa dokumen di dashboard (STNK, KIR, SIM 30 hari ke depan) | Cegah unit/driver tidak legal | S | Antara fase |
| B-16 | Realtime papan dispatch (Supabase Realtime) tanpa tombol muat ulang | Visibilitas langsung | S | Antara fase |
| B-17 | Optimasi urutan titik multidrop (rute terpendek) via routing API | Hemat BBM dan waktu | L | Fase 4 |
| B-18 | Kalender penjadwalan unit dan driver (ketersediaan mingguan) | Cegah bentrok sejak awal | M | Fase 3 |
| B-19 | Tracking GPS live dari HP driver dan link tracking publik untuk customer | Transparansi customer | L | Fase 4 |
| B-20 | Notifikasi WhatsApp (dispatch ke driver, ETA ke customer, pengingat) | Tanpa telepon manual | M | Fase 4 |

## Finansial dan laporan

| ID | Item | Nilai | Usaha | Target |
|---|---|---|---|---|
| B-30 | Margin guard saat quotation: blok atau minta persetujuan Owner jika margin di bawah batas minimum | Cegah kerugian | S | Fase 3 |
| B-31 | Laporan margin per customer, per rute, per armada, per vendor | Keputusan harga | M | Fase 3 |
| B-32 | Vendor scorecard (ketepatan, harga, frekuensi masalah) | Negosiasi sewa | M | Fase 4 |
| B-33 | Ekspor laporan ke Excel/PDF | Untuk akuntan | S | Fase 3 |
| B-34 | Rekonsiliasi pembayaran vendor sewa unit (AP) terhadap trip aktual | Bayar sesuai pemakaian | M | Fase 3 |

## Teknis dan keamanan

| ID | Item | Nilai | Usaha | Target |
|---|---|---|---|---|
| B-40 | Audit log lengkap semua perubahan data master dan keuangan | Akuntabilitas | M | Fase 4 |
| B-41 | Backup terjadwal ke luar Supabase dan upgrade plan sebelum go-live (free plan tanpa backup, bisa pause) | Keamanan data | S | Sebelum go-live |
| B-42 | Pindah hosting ke opsi yang boleh komersial (Vercel Pro atau Cloudflare Pages) | Kepatuhan ToS | S | Sebelum go-live |
| B-43 | Test otomatis end-to-end (Playwright) untuk alur kritis: kalkulator, dispatch, driver, uang jalan | Kurangi bug | L | Antara fase |
| B-44 | Monitoring error (Sentry free tier) | Tahu bug sebelum user lapor | S | Antara fase |
| B-45 | Rate limit dan proteksi brute-force login (cek setelan Supabase Auth) | Keamanan | S | Sebelum go-live |
| B-46 | Pindahkan parameter pajak per transaksi: konfirmasi perlakuan PPN/PPh 23 jasa angkutan dengan konsultan pajak | Kepatuhan pajak | S | Fase 3 |

## Selesai
_(belum ada; item yang dikerjakan dipindahkan ke sini dengan tanggal dan rujukan CHANGELOG)_

## Inbox ide mentah
_(tulis di sini, nanti dipilah dan diberi ID)_
