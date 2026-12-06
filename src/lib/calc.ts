import type { FuelType } from "./types";

export type Settings = Record<string, number>;

export interface CalcInput {
  fleet: {
    name: string;
    fuel_type: FuelType;
    km_per_liter: number;
    maintenance_per_km: number;
  };
  /** jarak rute satu arah (km) */
  distanceKm: number;
  /** total tarif tol satu arah untuk golongan armada ini */
  tollOneWay: number;
  roundTrip: boolean;
  /** jumlah titik drop (minimal 1) */
  drops: number;
  /** tambahan km di luar rute standar (multidrop, muter) */
  extraKm: number;
  /** override jumlah hari; kosong = otomatis dari jarak */
  daysOverride?: number | null;
  /** sewa unit vendor per hari */
  rentalDaily: number;
  /** gaji driver bulanan */
  driverMonthlySalary: number;
  /** biaya lain-lain (bongkar muat, dll) */
  otherCost: number;
  /** harga jual ke customer (sebelum PPN); kosong/0 = pakai harga saran */
  sellingPrice?: number | null;
  customer?: { ppn: boolean; pph23: boolean } | null;
  settings: Settings;
}

export interface CalcResult {
  totalKm: number;
  days: number;
  nights: number;
  liters: number;
  fuelPrice: number;
  // komponen uang jalan driver (cash)
  fuel: number;
  toll: number;
  meal: number;
  overnight: number;
  dropFee: number;
  parkingMisc: number;
  uangJalanRaw: number;
  uangJalan: number; // setelah pembulatan
  // biaya non-cash / alokasi
  rental: number;
  driverSalary: number;
  maintenance: number;
  overhead: number;
  other: number;
  totalCost: number;
  // harga & margin
  suggestedPrice: number;
  sellingPrice: number;
  usedSuggested: boolean;
  margin: number;
  marginPct: number;
  belowMin: boolean;
  belowTarget: boolean;
  ppnAmount: number;
  pph23Amount: number;
  invoiceTotal: number;
  cashReceived: number;
}

const FUEL_KEY: Record<FuelType, string> = {
  pertalite: "fuel_price_pertalite",
  pertamax: "fuel_price_pertamax",
  solar: "fuel_price_solar",
  dexlite: "fuel_price_dexlite",
};

function ceilTo(v: number, step: number): number {
  if (!step || step <= 0) return Math.round(v);
  return Math.ceil(v / step - 1e-9) * step;
}

const r0 = (n: number) => Math.round(n);

export function calculate(i: CalcInput): CalcResult {
  const s = i.settings;
  const g = (k: string, d = 0) => (typeof s[k] === "number" && !Number.isNaN(s[k]) ? s[k] : d);

  const legs = i.roundTrip ? 2 : 1;
  const drops = Math.max(1, Math.floor(i.drops || 1));
  const totalKm = (i.distanceKm + Math.max(0, i.extraKm || 0)) * legs;

  // hari kerja trip
  const autoDays = Math.max(1, Math.ceil(totalKm / Math.max(1, g("avg_km_per_day", 400))));
  const days = i.daysOverride && i.daysOverride > 0 ? Math.floor(i.daysOverride) : autoDays;
  const nights = Math.max(0, days - 1);

  // BBM
  const fuelPrice = g(FUEL_KEY[i.fleet.fuel_type]);
  const liters = (totalKm / i.fleet.km_per_liter) * (1 + g("fuel_buffer_pct", 0) / 100);
  const fuel = r0(liters * fuelPrice);

  // Tol
  const toll = r0(i.tollOneWay * legs);

  // Uang jalan komponen
  const meal = r0(days * g("meal_per_day"));
  const overnight = r0(nights * g("overnight_per_night"));
  const dropFee = r0((drops - 1) * g("multidrop_fee"));
  const parkingMisc = r0(g("parking_misc_per_trip"));

  const uangJalanRaw = fuel + toll + meal + overnight + dropFee + parkingMisc;
  const uangJalan = ceilTo(uangJalanRaw, g("allowance_round_to", 0));

  // Biaya lain
  const rental = r0(days * i.rentalDaily);
  const driverSalary = r0((i.driverMonthlySalary / Math.max(1, g("working_days_per_month", 26))) * days);
  const maintenance = r0(totalKm * i.fleet.maintenance_per_km);
  const overhead = r0(days * g("overhead_per_day"));
  const other = r0(i.otherCost || 0);

  const totalCost = uangJalan + rental + driverSalary + maintenance + overhead + other;

  const target = g("target_margin_pct", 20);
  const minMargin = g("min_margin_pct", 10);
  const suggestedPrice = ceilTo(totalCost / (1 - Math.min(target, 95) / 100), 5000);

  const usedSuggested = !i.sellingPrice || i.sellingPrice <= 0;
  const sellingPrice = usedSuggested ? suggestedPrice : r0(i.sellingPrice as number);

  const margin = sellingPrice - totalCost;
  const marginPct = sellingPrice > 0 ? (margin / sellingPrice) * 100 : 0;

  const ppnAmount = i.customer?.ppn ? r0((sellingPrice * g("ppn_pct", 11)) / 100) : 0;
  const pph23Amount = i.customer?.pph23 ? r0((sellingPrice * g("pph23_pct", 2)) / 100) : 0;
  const invoiceTotal = sellingPrice + ppnAmount;
  const cashReceived = invoiceTotal - pph23Amount;

  return {
    totalKm, days, nights, liters, fuelPrice,
    fuel, toll, meal, overnight, dropFee, parkingMisc, uangJalanRaw, uangJalan,
    rental, driverSalary, maintenance, overhead, other, totalCost,
    suggestedPrice, sellingPrice, usedSuggested, margin, marginPct,
    belowMin: marginPct < minMargin,
    belowTarget: marginPct < target,
    ppnAmount, pph23Amount, invoiceTotal, cashReceived,
  };
}
