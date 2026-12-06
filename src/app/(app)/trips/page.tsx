"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, pct, dateID, num } from "@/lib/format";
import { TRIP_STATUS, type Row } from "@/lib/types";

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-mist-200 text-ink-700",
  assigned: "bg-blue-100 text-blue-700",
  on_the_way: "bg-orange-100 text-orange-700",
  delivered: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
};

export default function TripsPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const canEdit = me.role !== "driver";
  const canDelete = me.role === "owner";

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState<Row | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("trips")
      .select("*, customers(name), routes(name,origin,destination), fleet_types(name), vehicles(plate), drivers(name)")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setRows(data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function setStatus(id: string, status: string) {
    const { error } = await supabase.from("trips").update({ status }).eq("id", id);
    if (error) alert(error.message);
    else setRows((p) => p.map((r) => (r.id === id ? { ...r, status } : r)));
  }

  async function remove(id: string) {
    if (!confirm("Hapus trip ini?")) return;
    const { error } = await supabase.from("trips").delete().eq("id", id);
    if (error) alert(error.message);
    else { setDetail(null); load(); }
  }

  const shown = rows.filter((r) => filter === "all" || r.status === filter);
  const c = detail?.calc as Row | undefined;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Daftar Trip</h1>
          <p className="mt-1 text-sm text-mist-500">Semua trip beserta biaya dan margin yang tercatat.</p>
        </div>
        {canEdit && <Link href="/kalkulator" className="btn-primary"><Plus className="h-4 w-4" /> Trip Baru</Link>}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[{ value: "all", label: "Semua" }, ...TRIP_STATUS].map((s) => (
          <button key={s.value} onClick={() => setFilter(s.value)}
            className={clsx("rounded-full px-3 py-1 text-xs font-semibold", filter === s.value ? "bg-ink text-white" : "bg-white text-ink-700 border border-mist-300 hover:bg-mist-100")}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        {error && <div className="p-4 text-sm text-red-600">Gagal memuat: {error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">No. Trip</th><th className="th">Tanggal</th><th className="th">Customer</th>
                <th className="th">Rute</th><th className="th">Armada / Unit</th><th className="th">Driver</th>
                <th className="th">Status</th>
                {canEdit && <><th className="th text-right">Uang Jalan</th><th className="th text-right">Harga Jual</th><th className="th text-right">Margin</th></>}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td className="td text-mist-500" colSpan={10}>Memuat...</td></tr>}
              {!loading && shown.length === 0 && <tr><td className="td text-mist-500" colSpan={10}>Belum ada trip.</td></tr>}
              {shown.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-mist-100/60" onClick={() => setDetail(r)}>
                  <td className="td font-semibold">{r.trip_no}</td>
                  <td className="td whitespace-nowrap">{dateID(r.trip_date)}</td>
                  <td className="td">{r.customers?.name ?? "-"}</td>
                  <td className="td whitespace-nowrap">{r.routes?.name ?? "-"}{r.round_trip ? " (PP)" : ""}</td>
                  <td className="td whitespace-nowrap">{r.fleet_types?.name ?? "-"}{r.vehicles?.plate ? ` / ${r.vehicles.plate}` : ""}</td>
                  <td className="td">{r.drivers?.name ?? "-"}</td>
                  <td className="td" onClick={(e) => e.stopPropagation()}>
                    {canEdit ? (
                      <select className={clsx("badge cursor-pointer border-0 py-1", STATUS_STYLE[r.status])} value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}>
                        {TRIP_STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    ) : (
                      <span className={clsx("badge", STATUS_STYLE[r.status])}>{TRIP_STATUS.find((s) => s.value === r.status)?.label}</span>
                    )}
                  </td>
                  {canEdit && (
                    <>
                      <td className="td text-right whitespace-nowrap">{rp(r.uang_jalan)}</td>
                      <td className="td text-right whitespace-nowrap">{rp(r.selling_price)}</td>
                      <td className={clsx("td text-right whitespace-nowrap font-semibold", Number(r.margin) < 0 ? "text-red-600" : "text-green-700")}>
                        {rp(r.margin)} <span className="text-xs font-normal text-mist-500">({pct(r.margin_pct)})</span>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDetail(null)} />
          <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-mist-200 bg-white px-5 py-4">
              <div>
                <h2 className="text-lg font-bold">{detail.trip_no}</h2>
                <p className="text-xs text-mist-500">{detail.customers?.name ?? "Tanpa customer"} - {detail.routes?.name}</p>
              </div>
              <button onClick={() => setDetail(null)} aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <Info k="Tanggal" v={dateID(detail.trip_date)} />
                <Info k="Armada / Unit" v={`${detail.fleet_types?.name ?? "-"}${detail.vehicles?.plate ? " / " + detail.vehicles.plate : ""}`} />
                <Info k="Driver" v={detail.drivers?.name ?? "-"} />
                <Info k="Jarak total" v={c ? `${num(c.totalKm)} km, ${detail.days} hari` : `${detail.days} hari`} />
                <Info k="Titik drop" v={String(detail.drops)} />
                <Info k="Tipe" v={detail.round_trip ? "Pulang-pergi" : "Sekali jalan"} />
              </div>
              {canEdit && (
                <div className="space-y-1">
                  <Row2 k="BBM" v={detail.fuel_cost} />
                  <Row2 k="Tol" v={detail.toll_cost} />
                  <Row2 k="Total uang jalan (termasuk makan, inap, drop, parkir)" v={detail.uang_jalan} bold />
                  <Row2 k="Sewa unit" v={detail.rental_cost} />
                  <Row2 k="Gaji driver (alokasi)" v={detail.driver_cost} />
                  <Row2 k="Perawatan" v={detail.maintenance_cost} />
                  <Row2 k="Overhead" v={detail.overhead_cost} />
                  <Row2 k="Biaya lain" v={detail.other_cost} />
                  <Row2 k="Total biaya" v={detail.total_cost} bold />
                  <Row2 k="Harga jual" v={detail.selling_price} />
                  <Row2 k="Margin" v={detail.margin} bold />
                  <Row2 k="PPN" v={detail.ppn_amount} />
                  <Row2 k="PPh 23 (dipotong customer)" v={detail.pph23_amount} />
                </div>
              )}
              {detail.notes && <p className="rounded-lg bg-mist-100 p-3 text-mist-500">{detail.notes}</p>}
              <p className="text-xs text-mist-500">Angka biaya adalah snapshot saat trip dibuat dan tidak berubah jika parameter diubah kemudian.</p>
              {canDelete && (
                <button className="btn-danger w-full" onClick={() => remove(detail.id)}><Trash2 className="h-4 w-4" /> Hapus Trip</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="label">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}

function Row2({ k, v, bold }: { k: string; v: number; bold?: boolean }) {
  return (
    <div className={clsx("flex justify-between gap-3", bold && "border-t border-mist-200 pt-1 font-bold")}>
      <span>{k}</span><span className="whitespace-nowrap">{rp(v)}</span>
    </div>
  );
}
