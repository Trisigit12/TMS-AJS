"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, pct, dateID } from "@/lib/format";
import { TRIP_STATUS, type Row } from "@/lib/types";
import { TRIP_STATUS_STYLE } from "@/lib/labels";

export default function TripsPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const me = useMe();
  const isOps = me.role === "owner" || me.role === "operational";

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("trips")
      .select("*, customers(name), routes(name), fleet_types(name), vehicles(plate), drivers(name), trip_stops(id,status)")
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

  const s = q.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (filter !== "all" && r.status !== filter) return false;
    if (!s) return true;
    return [r.trip_no, r.customers?.name, r.routes?.name, r.vehicles?.plate, r.drivers?.name]
      .some((x) => String(x ?? "").toLowerCase().includes(s));
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Daftar Trip</h1>
          <p className="mt-1 text-sm text-mist-500">Klik baris untuk membuka detail: titik drop, penugasan, uang jalan, dan foto POD.</p>
        </div>
        <Link href="/kalkulator" className="btn-primary"><Plus className="h-4 w-4" /> Trip Baru</Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[{ value: "all", label: "Semua" }, ...TRIP_STATUS].map((x) => (
          <button key={x.value} onClick={() => setFilter(x.value)}
            className={clsx("rounded-full px-3 py-1 text-xs font-semibold", filter === x.value ? "bg-ink text-white" : "border border-mist-300 bg-white text-ink-700 hover:bg-mist-100")}>
            {x.label}
          </button>
        ))}
        <input className="input ml-auto !w-56" placeholder="Cari trip, customer, plat..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card overflow-hidden">
        {error && <div className="p-4 text-sm text-red-600">Gagal memuat: {error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">No. Trip</th><th className="th">Tanggal</th><th className="th">Customer</th>
                <th className="th">Rute</th><th className="th">Unit / Driver</th><th className="th">Drop</th>
                <th className="th">Status</th>
                <th className="th text-right">Harga Jual</th><th className="th text-right">Margin</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td className="td text-mist-500" colSpan={9}>Memuat...</td></tr>}
              {!loading && shown.length === 0 && <tr><td className="td text-mist-500" colSpan={9}>Belum ada trip.</td></tr>}
              {shown.map((r) => {
                const done = (r.trip_stops ?? []).filter((x: Row) => x.status === "delivered" || x.status === "failed").length;
                const total = (r.trip_stops ?? []).length;
                return (
                  <tr key={r.id} className="cursor-pointer hover:bg-mist-100/60" onClick={() => router.push(`/trips/${r.id}`)}>
                    <td className="td font-semibold">{r.trip_no}</td>
                    <td className="td whitespace-nowrap">{dateID(r.trip_date)}</td>
                    <td className="td">{r.customers?.name ?? "-"}</td>
                    <td className="td whitespace-nowrap">{r.routes?.name ?? "-"}{r.round_trip ? " (PP)" : ""}</td>
                    <td className="td whitespace-nowrap">
                      {r.vehicles?.plate ?? <span className="text-red-600">belum ada unit</span>}
                      <div className="text-xs text-mist-500">{r.drivers?.name ?? "belum ada driver"}</div>
                    </td>
                    <td className="td whitespace-nowrap">{total > 0 ? `${done}/${total}` : r.drops}</td>
                    <td className="td" onClick={(e) => e.stopPropagation()}>
                      {isOps ? (
                        <select className={clsx("badge cursor-pointer border-0 py-1", TRIP_STATUS_STYLE[r.status])} value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}>
                          {TRIP_STATUS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                        </select>
                      ) : (
                        <span className={clsx("badge", TRIP_STATUS_STYLE[r.status])}>{TRIP_STATUS.find((x) => x.value === r.status)?.label}</span>
                      )}
                    </td>
                    <td className="td text-right whitespace-nowrap">{rp(r.selling_price)}</td>
                    <td className={clsx("td text-right whitespace-nowrap font-semibold", Number(r.margin) < 0 ? "text-red-600" : "text-green-700")}>
                      {rp(r.margin)} <span className="text-xs font-normal text-mist-500">({pct(r.margin_pct)})</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
