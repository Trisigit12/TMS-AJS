import assert from "node:assert/strict";
import { calculate, type Settings } from "./calc";

const settings: Settings = {
  fuel_price_solar: 6800, fuel_price_pertalite: 10000, fuel_price_pertamax: 12500, fuel_price_dexlite: 13500,
  fuel_buffer_pct: 10, meal_per_day: 100000, overnight_per_night: 150000, multidrop_fee: 75000,
  parking_misc_per_trip: 50000, allowance_round_to: 5000, avg_km_per_day: 400, working_days_per_month: 26,
  overhead_per_day: 100000, target_margin_pct: 20, min_margin_pct: 10, ppn_pct: 11, pph23_pct: 2,
};

const cdd = { name: "CDD", fuel_type: "solar" as const, km_per_liter: 7.5, maintenance_per_km: 600 };

// 1) CDD Jakarta - Bandung PP, 1 drop, tanpa override
{
  const r = calculate({
    fleet: cdd, distanceKm: 150, tollOneWay: 100000, roundTrip: true, drops: 1, extraKm: 0,
    rentalDaily: 800000, driverMonthlySalary: 5200000, otherCost: 0, settings,
    customer: { ppn: true, pph23: true },
  });
  assert.equal(r.totalKm, 300);
  assert.equal(r.days, 1);
  assert.equal(r.toll, 200000);
  // liter = 300/7.5*1.1 = 44 ; fuel = 44*6800 = 299200
  assert.equal(r.fuel, 299200);
  assert.equal(r.meal, 100000);
  assert.equal(r.overnight, 0);
  assert.equal(r.dropFee, 0);
  // raw = 299200 + 200000 + 100000 + 0 + 0 + 50000 = 649200 -> 650000
  assert.equal(r.uangJalanRaw, 649200);
  assert.equal(r.uangJalan, 650000);
  assert.equal(r.rental, 800000);
  assert.equal(r.driverSalary, 200000); // 5.2jt/26
  assert.equal(r.maintenance, 180000);
  assert.equal(r.overhead, 100000);
  assert.equal(r.totalCost, 650000 + 800000 + 200000 + 180000 + 100000);
  // harga saran memberi margin >= target
  assert.ok(r.marginPct >= 20 - 1e-9);
  assert.ok(r.usedSuggested);
  assert.equal(r.ppnAmount, Math.round(r.sellingPrice * 0.11));
  assert.equal(r.pph23Amount, Math.round(r.sellingPrice * 0.02));
  assert.equal(r.cashReceived, r.invoiceTotal - r.pph23Amount);
}

// 2) Multidrop + hari override + harga jual manual rugi -> peringatan
{
  const r = calculate({
    fleet: cdd, distanceKm: 30, tollOneWay: 20000, roundTrip: false, drops: 4, extraKm: 20,
    daysOverride: 1, rentalDaily: 800000, driverMonthlySalary: 5200000, otherCost: 50000,
    sellingPrice: 1000000, settings, customer: null,
  });
  assert.equal(r.totalKm, 50);
  assert.equal(r.dropFee, 225000); // 3 drop tambahan
  assert.ok(r.margin < 0);
  assert.ok(r.belowMin && r.belowTarget);
  assert.equal(r.ppnAmount, 0);
  assert.equal(r.usedSuggested, false);
}

// 3) Jakarta - Surabaya PP: hari & inap otomatis
{
  const r = calculate({
    fleet: { name: "Wingbox", fuel_type: "solar", km_per_liter: 4.5, maintenance_per_km: 1100 },
    distanceKm: 790, tollOneWay: 1000000, roundTrip: true, drops: 1, extraKm: 0,
    rentalDaily: 1700000, driverMonthlySalary: 6000000, otherCost: 0, settings,
  });
  assert.equal(r.totalKm, 1580);
  assert.equal(r.days, 4); // ceil(1580/400)
  assert.equal(r.nights, 3);
  assert.equal(r.overnight, 450000);
  assert.equal(r.meal, 400000);
}

console.log("calc.test.ts: semua test lulus");
