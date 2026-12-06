import type { Role } from "./types";

export type ColType = "text" | "textarea" | "number" | "money" | "bool" | "select" | "ref" | "multiref" | "date";

export interface Col {
  key: string;
  label: string;
  type: ColType;
  options?: { value: string; label: string }[];
  ref?: { table: string; label: string };
  required?: boolean;
  readOnly?: boolean;
  hideInTable?: boolean;
  suffix?: string;
  default?: any;
}

export interface MasterCfg {
  slug: string;
  title: string;
  subtitle: string;
  table: string;
  order: string;
  cols: Col[];
  read: Role[];
  write: Role[];
  remove: Role[];
  canCreate?: boolean;
  note?: string;
}

const STAFF: Role[] = ["owner", "operational", "marketing"];
const OPS: Role[] = ["owner", "operational"];
const OWNER: Role[] = ["owner"];

export const MASTER: Record<string, MasterCfg> = {
  customers: {
    slug: "customers", title: "Customer", subtitle: "Data pelanggan dan pengaturan pajak invoice", table: "customers", order: "name",
    read: STAFF, write: STAFF, remove: OWNER,
    cols: [
      { key: "name", label: "Nama Perusahaan", type: "text", required: true },
      { key: "pic", label: "PIC", type: "text" },
      { key: "phone", label: "No. HP / WA", type: "text" },
      { key: "email", label: "Email", type: "text", hideInTable: true },
      { key: "address", label: "Alamat", type: "textarea", hideInTable: true },
      { key: "npwp", label: "NPWP", type: "text", hideInTable: true },
      { key: "ppn", label: "Kena PPN", type: "bool", default: true },
      { key: "pph23", label: "Potong PPh 23", type: "bool", default: true },
      { key: "term_days", label: "Termin Bayar", type: "number", suffix: "hari", default: 30 },
    ],
    note: "Perlakuan PPN dan PPh 23 untuk jasa angkutan bisa berbeda per transaksi. Konfirmasi dengan konsultan pajak lalu atur per customer di sini.",
  },
  vendors: {
    slug: "vendors", title: "Vendor Sewa Unit", subtitle: "Vendor yang menyewakan unit ke Ada Jalan Saudara", table: "vendors", order: "name",
    read: OPS, write: OPS, remove: OWNER,
    cols: [
      { key: "name", label: "Nama Vendor", type: "text", required: true },
      { key: "pic", label: "PIC", type: "text" },
      { key: "phone", label: "No. HP / WA", type: "text" },
      { key: "address", label: "Alamat", type: "textarea", hideInTable: true },
      { key: "bank_name", label: "Bank", type: "text", hideInTable: true },
      { key: "bank_account", label: "No. Rekening", type: "text", hideInTable: true },
      { key: "notes", label: "Catatan", type: "textarea", hideInTable: true },
    ],
  },
  "fleet-types": {
    slug: "fleet-types", title: "Tipe Armada", subtitle: "Parameter biaya per jenis kendaraan (konsumsi BBM, golongan tol, perawatan)", table: "fleet_types", order: "code",
    read: STAFF, write: OPS, remove: OWNER,
    cols: [
      { key: "code", label: "Kode", type: "text", required: true },
      { key: "name", label: "Nama", type: "text", required: true },
      { key: "fuel_type", label: "Jenis BBM", type: "select", required: true, default: "solar", options: [
        { value: "pertalite", label: "Pertalite" }, { value: "pertamax", label: "Pertamax" },
        { value: "solar", label: "Solar" }, { value: "dexlite", label: "Dexlite" },
      ] },
      { key: "km_per_liter", label: "Konsumsi BBM", type: "number", suffix: "km/liter", required: true },
      { key: "toll_class", label: "Golongan Tol", type: "select", required: true, default: "2", options: [
        { value: "1", label: "Golongan I" }, { value: "2", label: "Golongan II" }, { value: "3", label: "Golongan III" },
        { value: "4", label: "Golongan IV" }, { value: "5", label: "Golongan V" },
      ] },
      { key: "cap_kg", label: "Kapasitas", type: "number", suffix: "kg" },
      { key: "cap_cbm", label: "Volume", type: "number", suffix: "cbm" },
      { key: "maintenance_per_km", label: "Biaya Perawatan per km", type: "money", default: 0 },
      { key: "default_rental_daily", label: "Tarif Sewa Default / Hari", type: "money", default: 0 },
      { key: "active", label: "Aktif", type: "bool", default: true },
    ],
    note: "Konsumsi BBM, golongan tol, dan tarif sewa di sini adalah asumsi awal. Sesuaikan dengan kondisi unit vendor Anda.",
  },
  vehicles: {
    slug: "vehicles", title: "Unit (Sewa)", subtitle: "Unit sewa dari vendor (sewa unit saja, tanpa kepemilikan)", table: "vehicles", order: "plate",
    read: STAFF, write: OPS, remove: OWNER,
    cols: [
      { key: "plate", label: "Plat Nomor", type: "text", required: true },
      { key: "fleet_type_id", label: "Tipe Armada", type: "ref", required: true, ref: { table: "fleet_types", label: "name" } },
      { key: "vendor_id", label: "Vendor", type: "ref", ref: { table: "vendors", label: "name" } },
      { key: "rental_daily", label: "Sewa / Hari (kosong = default tipe)", type: "money" },
      { key: "rental_monthly", label: "Sewa / Bulan", type: "money", hideInTable: true },
      { key: "status", label: "Status", type: "select", default: "available", options: [
        { value: "available", label: "Tersedia" }, { value: "on_trip", label: "Sedang Jalan" },
        { value: "maintenance", label: "Perawatan" }, { value: "returned", label: "Dikembalikan" },
      ] },
      { key: "stnk_expiry", label: "STNK Berlaku s/d", type: "date", hideInTable: true },
      { key: "kir_expiry", label: "KIR Berlaku s/d", type: "date", hideInTable: true },
      { key: "notes", label: "Catatan", type: "textarea", hideInTable: true },
    ],
  },
  drivers: {
    slug: "drivers", title: "Driver", subtitle: "Data driver dan gaji bulanan", table: "drivers", order: "name",
    read: OPS, write: OPS, remove: OWNER,
    cols: [
      { key: "name", label: "Nama", type: "text", required: true },
      { key: "phone", label: "No. HP / WA", type: "text" },
      { key: "license_no", label: "No. SIM", type: "text", hideInTable: true },
      { key: "license_expiry", label: "SIM Berlaku s/d", type: "date", hideInTable: true },
      { key: "monthly_salary", label: "Gaji Bulanan", type: "money", required: true, default: 0 },
      { key: "status", label: "Status", type: "select", default: "active", options: [
        { value: "active", label: "Aktif" }, { value: "inactive", label: "Nonaktif" },
      ] },
      { key: "user_id", label: "Akun Login (untuk app driver)", type: "ref", hideInTable: true, ref: { table: "profiles", label: "full_name" } },
    ],
  },
  "toll-rates": {
    slug: "toll-rates", title: "Tarif Tol", subtitle: "Tarif per ruas tol menurut golongan kendaraan", table: "toll_rates", order: "name",
    read: STAFF, write: OPS, remove: OWNER,
    cols: [
      { key: "name", label: "Ruas Tol", type: "text", required: true },
      { key: "gol1", label: "Gol I", type: "money", default: 0 },
      { key: "gol2", label: "Gol II", type: "money", default: 0 },
      { key: "gol3", label: "Gol III", type: "money", default: 0 },
      { key: "gol4", label: "Gol IV", type: "money", default: 0 },
      { key: "gol5", label: "Gol V", type: "money", default: 0 },
      { key: "is_verified", label: "Terverifikasi", type: "bool", default: false },
      { key: "notes", label: "Catatan", type: "text", hideInTable: true },
    ],
    note: "Tarif awal adalah ESTIMASI. Cocokkan dengan struk tol atau tarif resmi, lalu centang Terverifikasi.",
  },
  routes: {
    slug: "routes", title: "Rute", subtitle: "Jarak, durasi, dan ruas tol per rute (satu arah)", table: "routes", order: "name",
    read: STAFF, write: OPS, remove: OWNER,
    cols: [
      { key: "name", label: "Nama Rute", type: "text", required: true },
      { key: "origin", label: "Asal", type: "text", required: true },
      { key: "destination", label: "Tujuan", type: "text", required: true },
      { key: "region", label: "Wilayah", type: "select", default: "jabodetabek", options: [
        { value: "jabodetabek", label: "Jabodetabek" }, { value: "jawa", label: "Luar Kota (Jawa)" },
      ] },
      { key: "distance_km", label: "Jarak Satu Arah", type: "number", suffix: "km", required: true },
      { key: "duration_hours", label: "Durasi", type: "number", suffix: "jam" },
      { key: "toll_ids", label: "Ruas Tol yang Dilewati", type: "multiref", ref: { table: "toll_rates", label: "name" } },
      { key: "active", label: "Aktif", type: "bool", default: true },
      { key: "notes", label: "Catatan", type: "textarea", hideInTable: true },
    ],
    note: "Jarak dan ruas tol awal adalah estimasi. Cek dengan Google Maps / struk tol aktual, lalu koreksi.",
  },
  settings: {
    slug: "settings", title: "Parameter Biaya", subtitle: "Harga BBM, uang makan/inap, margin target, tarif pajak", table: "settings", order: "sort",
    read: STAFF, write: OWNER, remove: [], canCreate: false,
    cols: [
      { key: "grp", label: "Grup", type: "text", readOnly: true },
      { key: "label", label: "Parameter", type: "text", readOnly: true },
      { key: "value", label: "Nilai", type: "number", required: true },
      { key: "unit", label: "Satuan", type: "text", readOnly: true },
    ],
    note: "Hanya Owner yang dapat mengubah parameter. Perubahan berlaku untuk perhitungan trip berikutnya (trip lama tidak berubah).",
  },
  users: {
    slug: "users", title: "Pengguna & Role", subtitle: "Atur role akses pengguna", table: "profiles", order: "created_at",
    read: OWNER, write: OWNER, remove: [], canCreate: false,
    cols: [
      { key: "full_name", label: "Nama", type: "text" },
      { key: "email", label: "Email", type: "text", readOnly: true },
      { key: "role", label: "Role", type: "select", required: true, default: "driver", options: [
        { value: "owner", label: "Owner" }, { value: "operational", label: "Operational" },
        { value: "marketing", label: "Marketing" }, { value: "driver", label: "Driver" },
      ] },
    ],
    note: "Tambah pengguna baru lewat Supabase Dashboard > Authentication > Users > Add user. Setelah login pertama, atur role-nya di sini. User pertama otomatis Owner.",
  },
};
