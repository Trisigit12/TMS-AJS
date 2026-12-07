"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { dateID } from "@/lib/format";
import type { Row } from "@/lib/types";

type Props = {
  trip: Row; // minimal: id, trip_no, trip_date, status, fleet_type_id, vehicle_id, driver_id
  driverLocked: boolean; // true jika sudah ada uang jalan aktif untuk driver saat ini
  onClose: () => void;
  onSaved: () => void;
};

function expiryWarn(label: string, date: string | null | undefined, tripDate: string): string | null {
  if (!date) return null;
  const d = new Date(date).getTime();
  const t = new Date(tripDate).getTime();
  if (Number.isNaN(d) || Number.isNaN(t)) return null;
  if (d < t) return `${label} sudah habis (${dateID(date)}) pada tanggal trip.`;
  if (d - t < 30 * 86400000) return `${label} habis dalam kurang dari 30 hari (${dateID(date)}).`;
  return null;
}

export default function AssignDialog({ trip, driverLocked, onClose, onSaved }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [vehicles, setVehicles] = useState<Row[]>([]);
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [busyTrips, setBusyTrips] = useState<Row[]>([]);
  const [vehicleId, setVehicleId] = useState<string>(trip.vehicle_id ?? "");
  const [driverId, setDriverId] = useState<string>(trip.driver_id ?? "");
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      const [v, d, b] = await Promise.all([
        supabase.from("vehicles").select("*, fleet_types(name)").order("plate"),
        supabase.from("drivers").select("*").eq("status", "active").order("name"),
        supabase
          .from("trips")
          .select("id,trip_no,vehicle_id,driver_id")
          .eq("trip_date", trip.trip_date)
          .in("status", ["assigned", "on_the_way"])
          .neq("id", trip.id),
      ]);
      setVehicles(v.data ?? []);
      setDrivers(d.data ?? []);
      setBusyTrips(b.data ?? []);
      setLoading(false);
    })();
  }, [supabase, trip.id, trip.trip_date]);

  const vehicleConflict = (id: string) => busyTrips.find((t) => t.vehicle_id === id)?.trip_no as string | undefined;
  const driverConflict = (id: string) => busyTrips.find((t) => t.driver_id === id)?.trip_no as string | undefined;

  const sameType = vehicles.filter((v) => !trip.fleet_type_id || v.fleet_type_id === trip.fleet_type_id);
  const vehicleList = showAll || sameType.length === 0 ? vehicles : sameType;
  const selV = vehicles.find((v) => v.id === vehicleId);
  const selD = drivers.find((d) => d.id === driverId);

  const warns: string[] = [];
  if (selV) {
    const c = vehicleConflict(selV.id);
    if (c) warns.push(`Unit ${selV.plate} sudah dipakai trip ${c} di tanggal yang sama.`);
    const a = expiryWarn("STNK", selV.stnk_expiry, trip.trip_date);
    const b = expiryWarn("KIR", selV.kir_expiry, trip.trip_date);
    if (a) warns.push(`${selV.plate}: ${a}`);
    if (b) warns.push(`${selV.plate}: ${b}`);
    if (selV.status === "maintenance") warns.push(`Unit ${selV.plate} berstatus Perawatan.`);
  }
  if (selD) {
    const c = driverConflict(selD.id);
    if (c) warns.push(`Driver ${selD.name} sudah ditugaskan di trip ${c} pada tanggal yang sama.`);
    const a = expiryWarn("SIM", selD.license_expiry, trip.trip_date);
    if (a) warns.push(`${selD.name}: ${a}`);
  }

  async function save() {
    setSaving(true);
    setErr("");
    const patch: Row = { vehicle_id: vehicleId || null, driver_id: driverId || null };
    if (vehicleId && driverId && trip.status === "draft") patch.status = "assigned";
    if ((!vehicleId || !driverId) && trip.status === "assigned") patch.status = "draft";
    const { error } = await supabase.from("trips").update(patch).eq("id", trip.id);
    setSaving(false);
    if (error) {
      setErr(error.message);
      return;
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-mist-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-bold">Penugasan Unit & Driver</h3>
            <p className="text-xs text-mist-500">{trip.trip_no} - {dateID(trip.trip_date)}</p>
          </div>
          <button onClick={onClose} aria-label="Tutup"><X className="h-5 w-5" /></button>
        </div>

        {loading ? (
          <div className="p-5 text-sm text-mist-500">Memuat...</div>
        ) : (
          <div className="space-y-4 p-5">
            <div>
              <label className="label">Unit Sewa</label>
              <select className="input" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">- belum ditentukan -</option>
                {vehicleList.map((v) => {
                  const c = vehicleConflict(v.id);
                  const off = v.status === "returned";
                  return (
                    <option key={v.id} value={v.id} disabled={off}>
                      {v.plate} ({v.fleet_types?.name ?? "-"}){c ? ` - dipakai ${c}` : ""}{off ? " - dikembalikan" : ""}
                    </option>
                  );
                })}
              </select>
              {sameType.length > 0 && (
                <label className="mt-1 flex items-center gap-2 text-xs text-mist-500">
                  <input type="checkbox" className="accent-orange-500" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                  Tampilkan unit dari semua tipe armada
                </label>
              )}
              {vehicles.length === 0 && <p className="mt-1 text-xs text-mist-500">Belum ada unit. Tambahkan di Master Data &gt; Unit (Sewa).</p>}
            </div>

            <div>
              <label className="label">Driver</label>
              <select className="input" value={driverId} disabled={driverLocked} onChange={(e) => setDriverId(e.target.value)}>
                <option value="">- belum ditentukan -</option>
                {drivers.map((d) => {
                  const c = driverConflict(d.id);
                  return <option key={d.id} value={d.id}>{d.name}{c ? ` - bertugas ${c}` : ""}</option>;
                })}
              </select>
              {driverLocked && <p className="mt-1 text-xs text-mist-500">Driver dikunci karena uang jalan sudah diajukan. Tolak pengajuan dulu jika ingin mengganti driver.</p>}
              {drivers.length === 0 && <p className="mt-1 text-xs text-mist-500">Belum ada driver aktif. Tambahkan di Master Data &gt; Driver.</p>}
            </div>

            {warns.length > 0 && (
              <div className="space-y-1 rounded-lg border border-brand-100 bg-brand-50 p-3 text-xs text-ink-700">
                {warns.map((w, i) => (
                  <div key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> {w}</div>
                ))}
              </div>
            )}

            <p className="text-xs text-mist-500">
              {trip.status === "draft"
                ? "Jika unit dan driver sama-sama dipilih, trip otomatis berstatus Siap Jalan dan muncul di aplikasi driver."
                : "Trip sudah Siap Jalan. Mengosongkan salah satu akan mengembalikannya ke Draft."}
            </p>
            {err && <p className="text-sm text-red-600">{err}</p>}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-mist-200 p-4">
          <button className="btn-ghost" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={save} disabled={saving || loading}>
            {saving ? "Menyimpan..." : vehicleId && driverId && trip.status === "draft" ? "Simpan & Dispatch" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
