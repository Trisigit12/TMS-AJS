# Ada Jalan Saudara - TMS (Fase 1)

Transport Management System untuk PT Ada Jalan Saudara.
Stack: Next.js 14 (App Router) + TypeScript + Tailwind + Supabase (Postgres, Auth, RLS).

## Isi Fase 1

- Login + 4 role: Owner, Operational, Marketing, Driver (akses dijaga di database lewat Row Level Security)
- Master data: Customer, Vendor Sewa Unit, Tipe Armada (Blind Van, CDE, CDE Long, CDD, CDD Long, Fuso, Wingbox), Unit Sewa, Driver, Tarif Tol, Rute, Parameter Biaya
- Kalkulator uang jalan: BBM, tol, uang makan, uang inap, fee multidrop, parkir, pembulatan
- Biaya lain: sewa unit vendor, gaji driver bulanan (dialokasikan per hari), perawatan per km, overhead
- Margin otomatis, harga jual saran berdasarkan target margin, peringatan margin di bawah batas
- Pajak invoice per customer: PPN dan PPh 23
- Trip tersimpan di database (data tidak hilang saat refresh), status trip, dashboard bulanan
- Rute Jabodetabek dan opsi ke Jawa (Bandung, Cirebon, Semarang, Surabaya)

## Setup (sekitar 15 menit)

### 1. Supabase (gratis)
1. Buat akun di https://supabase.com, klik New Project (region Singapore).
2. Buka **SQL Editor**, jalankan isi `supabase/001_schema.sql`, lalu `supabase/002_seed.sql`.
3. Buka **Project Settings > API**, salin `Project URL` dan `anon public key`.
4. Buka **Authentication > Users > Add user**, buat akun Anda sendiri (centang Auto Confirm). **User pertama otomatis jadi Owner.**
5. Tambah user lain dengan cara yang sama, lalu atur role-nya di menu **Pengguna & Role** di aplikasi.

### 2. Jalankan di VS Code
```bash
npm install
cp .env.example .env.local     # isi URL dan anon key dari langkah 1
npm run dev                    # buka http://localhost:3000
npm test                       # test engine perhitungan
```

### 3. Deploy gratis
- Push ke GitHub, import ke Vercel, isi dua environment variable yang sama.
- Catatan: Vercel Hobby dibatasi untuk penggunaan non-komersial. Untuk operasional bisnis sungguhan, pakai Vercel Pro atau Cloudflare Pages (cek syarat terbaru).
- Catatan: Supabase free bisa pause otomatis jika tidak aktif dan tidak punya backup otomatis. Saat go-live upgrade ke plan berbayar.

## PENTING: angka seed adalah estimasi

Semua data di `002_seed.sql` adalah **asumsi awal**, bukan data resmi:
- Konsumsi BBM, golongan tol, tarif sewa per tipe armada
- Tarif tol per ruas (ditandai belum terverifikasi) dan jarak rute
- Harga BBM, uang makan/inap, fee drop, overhead, target margin

Sebelum dipakai untuk quotation, koreksi di menu Tipe Armada, Tarif Tol, Rute, dan Parameter Biaya.
Golongan tol per jenis armada juga perlu dicek dengan struk tol aktual.

Perlakuan PPN dan PPh 23 untuk jasa angkutan bisa berbeda per transaksi. Konfirmasi dengan konsultan pajak, lalu atur per customer.

## Cara hitung (src/lib/calc.ts)

```
total km      = (jarak rute + tambahan km) x (2 jika PP)
hari          = ceil(total km / rata-rata km per hari)   (bisa di-override)
BBM           = total km / km per liter x (1 + buffer) x harga BBM
tol           = tarif tol golongan armada x (2 jika PP)
uang jalan    = BBM + tol + makan + inap + fee drop tambahan + parkir  (dibulatkan ke atas)
total biaya   = uang jalan + sewa unit x hari + gaji/26 x hari + perawatan + overhead + biaya lain
harga saran   = total biaya / (1 - target margin)
margin        = harga jual - total biaya
```

## Roadmap

| Fase | Isi |
|---|---|
| 1 (selesai) | Fondasi, master data, kalkulator, trip, margin |
| 2 | Multidrop detail per titik, dispatch, driver app (PWA), POD foto, pencairan uang jalan |
| 3 | Proforma invoice, approve customer lewat link, invoice otomatis, AR/AP vendor, P&L, payroll bulanan |
| 4 | Rekap aktual vs estimasi, GPS tracking, notifikasi WhatsApp, routing API, dashboard Owner, audit log |
