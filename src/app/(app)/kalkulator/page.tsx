"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Save } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { calculate, type Settings } from "@/lib/calc";
import { rp, num, pct } from "@/lib/format";
import type { Row } from "@/lib/types";

export default function KalkulatorPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const me = useMe();
  const allowed = me.role !== "driver";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [settings, setSettings] = useState<Settings>({});
  const [customers, setCustomers] = useState<Row[]>([]);
  const [routes, setRoutes] = useState<Row[]>([]);
  const [fleets, setFleets] = useState<Row[]>([]);
  const [vehicles, setVehicles] = useState<Row[]>([]);
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [tolls, setTolls] = useState<Row[]>([]);

  const [f, setF] = useState({
    customer_id: "", route_id: "", fleet_type_id: "", vehicle_id: "", driver_id: "",
    trip_date: new Date().toISOString().slice(0, 10),
    round_trip: true, drops: "1", extra_km: "0", days: "", rental: "", other: "0", price: "", notes: "",
  });
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));

  // titik drop (opsional diisi sekarang, bisa dilengkapi di detail trip)
  const [stops, setStops] = useState<{ name: string; address: string }[]>([]);
  const dropCount = Math.min(30, Math.max(1, Math.floor(Number(f.drops) || 1)));
  useEffect(() => {
    setStops((prev) => Array.from({ length: dropCount }, (_, i) => prev[i] ?? { name: "", address: "" }));
  }, [dropCount]);
  const setStop = (i: number, k: "name" | "address", v: string) =>
    setStops((prev) => prev.map((s, idx) => (idx === i ? { ...s, [k]: v } : s)));

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!allowed) return;
    (async () => {
      const [s, c, r, ft, v, d, t] = await Promise.all([
        supabase.from("settings").select("key,value"),
        supabase.from("customers").select("*").order("name"),
        supabase.from("routes").select("*").eq("active", true).order("name"),
        supabase.from("fleet_types").select("*").eq("active", true).order("code"),
        supabase.from("vehicles").select("*").order("plate"),
        supabase.from("drivers").select("*").eq("status", "active").order("name"),
        supabase.from("toll_rates").select("*"),
      ]);
      const err = [s, c, r, ft, v, t].find((x) => x.error)?.error;
      if (err) setLoadError(err.message);
      const map: Settings = {};
      (s.data ?? []).forEach((x: Row) => (map[x.key] = Number(x.value)));
      setSettings(map);
      setCustomers(c.data ?? []);
      setRoutes(r.data ?? []);
      setFleets(ft.data ?? []);
      setVehicles(v.data ?? []);
      setDrivers(d.data ?? []); // marketing: kosong (RLS), pakai gaji default
      setTolls(t.data ?? []);
      setLoading(false);
    })();
  }, [supabase, allowed]);

  const customer = customers.find((x) => x.id === f.customer_id);
  const route = routes.find((x) => x.id === f.route_id);
  const fleet = fleets.find((x) => x.id === f.fleet_type_id);
  const vehicle = vehicles.find((x) => x.id === f.vehicle_id);
  const driver = drivers.find((x) => x.id === f.driver_id);
  const vehicleOptions = vehicles.filter((v) => !f.fleet_type_id || v.fleet_type_id === f.fleet_type_id);

  const routeTolls = route ? tolls.filter((t) => (route.toll_ids ?? []).includes(t.id)) : [];
  const tollOneWay = fleet ? routeTolls.reduce((a, t) => a + Number(t[`gol${fleet.toll_class}`] ?? 0), 0) : 0;
  const unverified = routeTolls.filter((t) => !t.is_verified).length;

  const rentalDaily = f.rental !== "" ? Number(f.rental) : vehicle?.rental_daily != null ? Number(vehicle.rental_daily) : Number(fleet?.default_rental_daily ?? 0);
  const salary = driver ? Number(driver.monthly_salary) : settings.default_driver_salary ?? 0;

  const res = useMemo(() => {
    if (!fleet || !route) return null;
    return calculate({
      fleet: {
        name: fleet.name, fuel_type: fleet.fuel_type,
        km_per_liter: Number(fleet.km_per_liter), maintenance_per_km: Number(fleet.maintenance_per_km),
      },
      distanceKm: Number(route.distance_km), tollOneWay, roundTrip: f.round_trip,
      drops: Number(f.drops) || 1, extraKm: Number(f.extra_km) || 0,
      daysOverride: f.days ? Number(f.days) : null,
      rentalDaily, driverMonthlySalary: salary, otherCost: Number(f.other) || 0,
      sellingPrice: f.price ? Number(f.price) : null,
      customer: customer ? { ppn: !!customer.ppn, pph23: !!customer.pph23 } : null,
      settings,
    });
  }, [fleet, route, tollOneWay, f, rentalDaily, salary, customer, settings]);

  async function save() {
    if (!res || !fleet || !route) return;
    setSaving(true);
    setSaveError("");
    // input mentah disimpan agar trip bisa dihitung ulang di masa depan
    const calcInput = {
      fleet: {
        name: fleet.name, fuel_type: fleet.fuel_type,
        km_per_liter: Number(fleet.km_per_liter), maintenance_per_km: Number(fleet.maintenance_per_km),
      },
      distanceKm: Number(route.distance_km), tollOneWay, roundTrip: f.round_trip,
      drops: Number(f.drops) || 1, extraKm: Number(f.extra_km) || 0,
      daysOverride: f.days ? Number(f.days) : null,
      rentalDaily, driverMonthlySalary: salary, otherCost: Number(f.other) || 0,
      sellingPrice: f.price ? Number(f.price) : null,
      customer: customer ? { ppn: !!customer.ppn, pph23: !!customer.pph23 } : null,
      settings,
    };
    const { data: created, error } = await supabase.from("trips").insert({
      trip_date: f.trip_date,
      status: f.vehicle_id && f.driver_id ? "assigned" : "draft",
      customer_id: f.customer_id || null, route_id: route.id, fleet_type_id: fleet.id,
      vehicle_id: f.vehicle_id || null, driver_id: f.driver_id || null,
      round_trip: f.round_trip, drops: Number(f.drops) || 1, extra_km: Number(f.extra_km) || 0, days: res.days,
      fuel_cost: res.fuel, toll_cost: res.toll, uang_jalan: res.uangJalan, rental_cost: res.rental,
      driver_cost: res.driverSalary, maintenance_cost: res.maintenance, overhead_cost: res.overhead,
      other_cost: res.other, total_cost: res.totalCost, selling_price: res.sellingPrice,
      margin: res.margin, margin_pct: Number(res.marginPct.toFixed(2)),
      ppn_amount: res.ppnAmount, pph23_amount: res.pph23Amount,
      calc: res, calc_input: calcInput, notes: f.notes || null,
    }).select("id").single();
    if (error || !created) {
      setSaving(false);
      setSaveError(error?.message ?? "Gagal menyimpan trip.");
      return;
    }
    const filled = stops
      .map((s, i) => ({ ...s, seq: i + 1 }))
      .filter((s) => s.name.trim())
      .map((s) => ({ trip_id: created.id, seq: s.seq, name: s.name.trim(), address: s.address.trim() || null }));
    if (filled.length) {
      const { error: e2 } = await supabase.from("trip_stops").insert(filled);
      if (e2) alert(`Trip tersimpan, tetapi titik drop gagal disimpan: ${e2.message}. Tambahkan ulang di halaman detail trip.`);
    }
    setSaving(false);
    router.push(`/trips/${created.id}`);
  }

  if (!allowed) return <div className="card p-6 text-sm text-mist-500">Anda tidak punya akses ke halaman ini.</div>;
  if (loading) return <div className="text-sm text-mist-500">Memuat data...</div>;

  return (
    <div>
      <div className="mb-6">
        <h1>Kalkulator Uang Jalan & Trip Baru</h1>
        <p className="mt-1 text-sm text-mist-500">Hitung uang jalan driver, total biaya, dan margin otomatis, lalu simpan sebagai trip.</p>
      </div>
      {loadError && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat sebagian data: {loadError}</div>}

      <div className="grid gap-6 xl:grid-cols-5">
        {/* FORM */}
        <div className="card space-y-4 p-5 xl:col-span-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Customer</label>
              <select className="input" value={f.customer_id} onChange={(e) => set("customer_id", e.target.value)}>
                <option value="">- pilih customer -</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tanggal Trip</label>
              <input className="input" type="date" value={f.trip_date} onChange={(e) => set("trip_date", e.target.value)} />
            </div>
            <div>
              <label className="label">Rute *</label>
              <select className="input" value={f.route_id} onChange={(e) => set("route_id", e.target.value)}>
                <option value="">- pilih rute -</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.name} ({num(r.distance_km)} km)</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tipe Armada *</label>
              <select className="input" value={f.fleet_type_id} onChange={(e) => { set("fleet_type_id", e.target.value); set("vehicle_id", ""); }}>
                <option value="">- pilih armada -</option>
                {fleets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Unit Sewa (opsional)</label>
              <select className="input" value={f.vehicle_id} onChange={(e) => set("vehicle_id", e.target.value)}>
                <option value="">- belum ditentukan -</option>
                {vehicleOptions.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Driver (opsional)</label>
              <select className="input" value={f.driver_id} onChange={(e) => set("driver_id", e.target.value)} disabled={drivers.length === 0}>
                <option value="">{drivers.length === 0 ? "gaji default dipakai" : "- belum ditentukan -"}</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="h-4 w-4 accent-orange-500" checked={f.round_trip} onChange={(e) => set("round_trip", e.target.checked)} />
                Pulang-pergi (PP): BBM, tol, dan jarak dihitung 2 arah
              </label>
            </div>
            <div>
              <label className="label">Jumlah Titik Drop</label>
              <input className="input" type="number" min={1} value={f.drops} onChange={(e) => set("drops", e.target.value)} />
            </div>
            <div>
              <label className="label">Tambahan km (multidrop)</label>
              <input className="input" type="number" min={0} value={f.extra_km} onChange={(e) => set("extra_km", e.target.value)} />
            </div>
            <div>
              <label className="label">Jumlah Hari (kosong = otomatis)</label>
              <input className="input" type="number" min={1} value={f.days} placeholder={res ? String(res.days) : "auto"} onChange={(e) => set("days", e.target.value)} />
            </div>
            <div>
              <label className="label">Sewa Unit / Hari (Rp)</label>
              <input className="input" type="number" min={0} value={f.rental} placeholder={String(rentalDaily)} onChange={(e) => set("rental", e.target.value)} />
            </div>
            <div>
              <label className="label">Biaya Lain (Rp)</label>
              <input className="input" type="number" min={0} value={f.other} onChange={(e) => set("other", e.target.value)} />
            </div>
            <div>
              <label className="label">Harga Jual (Rp)</label>
              <input className="input" type="number" min={0} value={f.price} placeholder={res ? `saran ${res.suggestedPrice}` : "otomatis"} onChange={(e) => set("price", e.target.value)} />
            </div>
          </div>

          <div className="rounded-xl border border-mist-200 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-bold">Titik Drop ({dropCount})</div>
              <div className="text-xs text-mist-500">Opsional sekarang, bisa dilengkapi di detail trip. Urutan = urutan kunjungan.</div>
            </div>
            <div className="space-y-2">
              {stops.map((s, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-5">
                  <div className="flex items-center gap-2 sm:col-span-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-brand">{i + 1}</span>
                    <input className="input" placeholder="Nama titik / penerima" value={s.name} onChange={(e) => setStop(i, "name", e.target.value)} />
                  </div>
                  <input className="input sm:col-span-3" placeholder="Alamat" value={s.address} onChange={(e) => setStop(i, "address", e.target.value)} />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Catatan</label>
            <textarea className="input min-h-[64px]" value={f.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>

          {unverified > 0 && (
            <div className="flex gap-2 rounded-lg border border-brand-100 bg-brand-50 p-3 text-sm text-ink-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              {unverified} ruas tol pada rute ini belum terverifikasi (masih estimasi). Cocokkan dengan tarif resmi di menu Tarif Tol.
            </div>
          )}
        </div>

        {/* HASIL */}
        <div className="xl:col-span-2">
          <div className="card sticky top-4 overflow-hidden">
            <div className="bg-ink px-5 py-4 text-white">
              <div className="text-xs font-semibold uppercase tracking-wide text-mist-300">Uang Jalan Driver</div>
              <div className="mt-1 text-3xl font-bold text-brand">{res ? rp(res.uangJalan) : "Rp -"}</div>
              {res && (
                <div className="mt-1 text-xs text-mist-300">
                  {num(res.totalKm)} km, {res.days} hari, {num(res.liters)} liter {fleet?.fuel_type}
                </div>
              )}
            </div>

            {!res ? (
              <div className="p-5 text-sm text-mist-500">Pilih rute dan tipe armada untuk melihat perhitungan.</div>
            ) : (
              <div className="p-5 text-sm">
                <Sect title="Komponen Uang Jalan">
                  <Line k={`BBM (${num(res.liters)} L x ${rp(res.fuelPrice)})`} v={res.fuel} />
                  <Line k="Tol" v={res.toll} />
                  <Line k={`Uang makan (${res.days} hari)`} v={res.meal} />
                  <Line k={`Uang inap (${res.nights} malam)`} v={res.overnight} />
                  <Line k={`Fee multidrop (${Math.max(0, (Number(f.drops) || 1) - 1)} drop tambahan)`} v={res.dropFee} />
                  <Line k="Parkir & lain-lain" v={res.parkingMisc} />
                  <Line k="Dibulatkan ke atas" v={res.uangJalan - res.uangJalanRaw} muted />
                  <Line k="Total uang jalan" v={res.uangJalan} bold />
                </Sect>
                <Sect title="Biaya Lainnya">
                  <Line k={`Sewa unit (${res.days} hari)`} v={res.rental} />
                  <Line k="Gaji driver (alokasi)" v={res.driverSalary} />
                  <Line k="Perawatan" v={res.maintenance} />
                  <Line k="Overhead" v={res.overhead} />
                  <Line k="Biaya lain" v={res.other} />
                </Sect>
                <Sect title="Total & Margin">
                  <Line k="Total biaya operasional" v={res.totalCost} bold />
                  <Line k={res.usedSuggested ? "Harga jual (saran sistem)" : "Harga jual"} v={res.sellingPrice} />
                  <div className={clsx("mt-2 flex items-center justify-between rounded-lg px-3 py-2 font-bold",
                    res.margin < 0 ? "bg-red-50 text-red-700" : res.belowMin ? "bg-orange-50 text-orange-700" : "bg-green-50 text-green-700")}>
                    <span>Margin</span>
                    <span>{rp(res.margin)} ({pct(res.marginPct)})</span>
                  </div>
                  {res.belowMin ? (
                    <p className="mt-2 flex gap-2 text-xs text-red-600"><AlertTriangle className="h-4 w-4 shrink-0" />
                      Margin di bawah batas minimum ({pct(settings.min_margin_pct)}). Harga saran untuk target {pct(settings.target_margin_pct)}: {rp(res.suggestedPrice)}.
                    </p>
                  ) : res.belowTarget ? (
                    <p className="mt-2 text-xs text-orange-600">Margin di bawah target ({pct(settings.target_margin_pct)}). Harga saran: {rp(res.suggestedPrice)}.</p>
                  ) : (
                    <p className="mt-2 flex gap-2 text-xs text-green-700"><CheckCircle2 className="h-4 w-4 shrink-0" /> Margin memenuhi target.</p>
                  )}
                </Sect>
                {customer && (
                  <Sect title="Pajak Invoice">
                    <Line k="Harga jual (DPP)" v={res.sellingPrice} />
                    <Line k={`PPN ${pct(settings.ppn_pct)}`} v={res.ppnAmount} />
                    <Line k="Total tagihan invoice" v={res.invoiceTotal} bold />
                    <Line k={`Dipotong PPh 23 ${pct(settings.pph23_pct)}`} v={-res.pph23Amount} muted />
                    <Line k="Kas diterima" v={res.cashReceived} bold />
                  </Sect>
                )}
                {saveError && <p className="mb-2 text-sm text-red-600">{saveError}</p>}
                <button className="btn-primary w-full" onClick={save} disabled={saving}>
                  <Save className="h-4 w-4" /> {saving ? "Menyimpan..." : "Simpan sebagai Trip"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Sect({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-mist-500">{title}</div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function Line({ k, v, bold, muted }: { k: string; v: number; bold?: boolean; muted?: boolean }) {
  return (
    <div className={clsx("flex items-center justify-between gap-3", bold && "border-t border-mist-200 pt-1 font-bold", muted && "text-mist-500")}>
      <span>{k}</span>
      <span className="whitespace-nowrap">{rp(v)}</span>
    </div>
  );
}
