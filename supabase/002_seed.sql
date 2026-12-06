-- =====================================================================
-- Seed master data awal Ada Jalan Saudara
-- SEMUA ANGKA DI SINI ADALAH ASUMSI / ESTIMASI AWAL. Wajib diverifikasi
-- dan diedit di aplikasi sebelum dipakai untuk quotation sungguhan.
-- =====================================================================

-- ---------- Parameter biaya ----------
insert into settings (key, label, grp, value, unit, sort) values
  ('fuel_price_pertalite', 'Harga Pertalite',                 'BBM',        10000,   'Rp/liter', 1),
  ('fuel_price_pertamax',  'Harga Pertamax',                  'BBM',        12500,   'Rp/liter', 2),
  ('fuel_price_solar',     'Harga Solar (Biosolar)',          'BBM',         6800,   'Rp/liter', 3),
  ('fuel_price_dexlite',   'Harga Dexlite',                   'BBM',        13500,   'Rp/liter', 4),
  ('fuel_buffer_pct',      'Buffer BBM (macet/idle/muatan)',  'BBM',           10,   '%',        5),
  ('meal_per_day',         'Uang makan driver per hari',      'Uang Jalan', 100000,  'Rp/hari',  10),
  ('overnight_per_night',  'Uang inap driver per malam',      'Uang Jalan', 150000,  'Rp/malam', 11),
  ('multidrop_fee',        'Fee per titik drop tambahan',     'Uang Jalan',  75000,  'Rp/drop',  12),
  ('parking_misc_per_trip','Parkir & lain-lain per trip',     'Uang Jalan',  50000,  'Rp/trip',  13),
  ('allowance_round_to',   'Pembulatan uang jalan ke atas',   'Uang Jalan',   5000,  'Rp',       14),
  ('avg_km_per_day',       'Rata-rata jarak tempuh per hari', 'Operasional',   400,  'km/hari',  20),
  ('working_days_per_month','Hari kerja per bulan (gaji)',    'Operasional',    26,  'hari',     21),
  ('default_driver_salary','Gaji driver default (jika belum pilih driver)', 'Operasional', 4500000, 'Rp/bulan', 22),
  ('overhead_per_day',     'Alokasi overhead (admin, kantor, dll)', 'Operasional', 100000, 'Rp/hari', 23),
  ('target_margin_pct',    'Target margin perusahaan',        'Margin',        20,   '%',        30),
  ('min_margin_pct',       'Batas margin minimum (peringatan)','Margin',       10,   '%',        31),
  ('ppn_pct',              'Tarif PPN',                       'Pajak',         11,   '%',        40),
  ('pph23_pct',            'Tarif PPh 23',                    'Pajak',          2,   '%',        41)
on conflict (key) do nothing;

-- ---------- Tipe armada (asumsi, sesuaikan dengan unit vendor) ----------
insert into fleet_types (code, name, fuel_type, km_per_liter, toll_class, cap_kg, cap_cbm, maintenance_per_km, default_rental_daily) values
  ('BV',   'Blind Van',  'pertalite', 10.0, 1,   700,  3.5,  350,  450000),
  ('CDE',  'CDE',        'solar',      9.0, 1,  1500,  8,    450,  550000),
  ('CDEL', 'CDE Long',   'solar',      8.5, 2,  2000, 11,    500,  650000),
  ('CDD',  'CDD',        'solar',      7.5, 2,  3500, 16,    600,  800000),
  ('CDDL', 'CDD Long',   'solar',      7.0, 2,  4000, 20,    650,  900000),
  ('FUSO', 'Fuso',       'solar',      5.5, 2,  8000, 28,    900, 1200000),
  ('WING', 'Wingbox',    'solar',      4.5, 3, 12000, 40,   1100, 1700000)
on conflict (code) do nothing;

-- ---------- Tarif tol per ruas (ESTIMASI, is_verified = false) ----------
-- Golongan II/III diestimasi 1.5x Gol I, IV/V diestimasi 2x Gol I.
insert into toll_rates (name, gol1, gol2, gol3, gol4, gol5, is_verified, notes)
select n, g1, round(g1 * 1.5), round(g1 * 1.5), g1 * 2, g1 * 2, false,
       'Estimasi awal - verifikasi dengan struk/tarif resmi'
from (values
  ('Tol Dalam Kota Jakarta (rata-rata)',            11000),
  ('JORR (rata-rata)',                              15000),
  ('Jakarta-Cikampek (Cawang-Karawang Barat)',      22000),
  ('Jagorawi (Cawang-Bogor)',                       10000),
  ('Jakarta-Tangerang',                              9000),
  ('Tangerang-Merak (Tangerang-Cikande)',           15000),
  ('Cipularang (Cikampek-Padalarang)',              55000),
  ('Cipali (Cikopo-Palimanan)',                    110000),
  ('Palimanan-Pejagan-Pemalang-Batang',            135000),
  ('Batang-Semarang',                               60000),
  ('Semarang-Solo',                                 55000),
  ('Solo-Ngawi-Kertosono-Surabaya',                240000)
) as t(n, g1)
where not exists (select 1 from toll_rates);

-- ---------- Rute (jarak ESTIMASI satu arah) ----------
insert into routes (name, origin, destination, region, distance_km, duration_hours, toll_ids, notes)
select r.name, r.origin, r.destination, r.region, r.km, r.hrs,
       array(select id from toll_rates where name = any(r.tolls)), 'Jarak & ruas tol estimasi awal - verifikasi'
from (values
  ('Jakarta - Cikarang',   'Jakarta', 'Cikarang',          'jabodetabek',  45, 1.5, array['Jakarta-Cikampek (Cawang-Karawang Barat)']),
  ('Jakarta - Bekasi',     'Jakarta', 'Bekasi',            'jabodetabek',  30, 1.2, array['Tol Dalam Kota Jakarta (rata-rata)','Jakarta-Cikampek (Cawang-Karawang Barat)']),
  ('Jakarta - Tangerang',  'Jakarta', 'Tangerang (Cikupa)','jabodetabek',  40, 1.3, array['Jakarta-Tangerang','Tangerang-Merak (Tangerang-Cikande)']),
  ('Jakarta - Bogor',      'Jakarta', 'Bogor',             'jabodetabek',  55, 1.7, array['Jagorawi (Cawang-Bogor)']),
  ('Jakarta - Depok',      'Jakarta', 'Depok',             'jabodetabek',  30, 1.2, array['JORR (rata-rata)']),
  ('Jakarta - Bandung',    'Jakarta', 'Bandung',           'jawa',        150, 3.5, array['Jakarta-Cikampek (Cawang-Karawang Barat)','Cipularang (Cikampek-Padalarang)']),
  ('Jakarta - Cirebon',    'Jakarta', 'Cirebon',           'jawa',        260, 4.5, array['Jakarta-Cikampek (Cawang-Karawang Barat)','Cipali (Cikopo-Palimanan)']),
  ('Jakarta - Semarang',   'Jakarta', 'Semarang',          'jawa',        450, 8.0, array['Jakarta-Cikampek (Cawang-Karawang Barat)','Cipali (Cikopo-Palimanan)','Palimanan-Pejagan-Pemalang-Batang','Batang-Semarang']),
  ('Jakarta - Surabaya',   'Jakarta', 'Surabaya',          'jawa',        790, 13.0, array['Jakarta-Cikampek (Cawang-Karawang Barat)','Cipali (Cikopo-Palimanan)','Palimanan-Pejagan-Pemalang-Batang','Batang-Semarang','Semarang-Solo','Solo-Ngawi-Kertosono-Surabaya'])
) as r(name, origin, destination, region, km, hrs, tolls)
where not exists (select 1 from routes);
