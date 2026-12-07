# Roadmap TMS Ada Jalan Saudara (4 Fase)

> Dokumen ini TERKUNCI. Cakupan fase tidak berubah tanpa persetujuan Owner.
> Ide baru masuk ke `BACKLOG.md`, bukan ke sini. Lihat aturan di sana.

| Fase | Cakupan | Status |
|---|---|---|
| 1. Fondasi | Login + 4 role, master data, kalkulator uang jalan, order/trip dasar, margin, PPN/PPh 23 | Selesai, diuji Owner |
| 2. Operasional | Multidrop per titik, dispatch, driver app (PWA), foto POD, pencairan uang jalan | Kode selesai, menunggu uji Owner |
| 3. Finansial | Proforma invoice, approve customer lewat link, invoice otomatis, AR/AP vendor, P&L, payroll bulanan | Belum mulai |
| 4. Hi-tech | Rekap aktual vs estimasi otomatis, GPS tracking, notifikasi WhatsApp, routing API, dashboard Owner, audit log | Belum mulai |

## Prinsip
- Satu fase = bisa dipakai production sendiri (tidak ada fitur setengah jadi yang menggantung).
- Data lama tidak boleh rusak oleh fase baru: semua perubahan database lewat migrasi bernomor `supabase/00X_*.sql` yang idempotent.
- Tarif, parameter, dan angka bisnis selalu bisa diedit di aplikasi, tidak di-hardcode.
