"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, UserCheck } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { dateID } from "@/lib/format";
import { ALLOWANCE_STATUS } from "@/lib/labels";
import type { Row } from "@/lib/types";
import AssignDialog from "@/components/trip/AssignDialog";

const SELECT =
  "id,trip_no,trip_date,status,drops,round_trip,fleet_type_id,vehicle_id,driver_id,completed_at," +
  "customers(name),routes(name),fleet_types(name),vehicles(plate),drivers(name),trip_stops(id,status),allowances(id,status,amount)";

const COLUMNS: { key: string; title: string; hint: string }[] = [
  { key: "draft", title: "Perlu Penugasan", hint: "Belum ada unit/driver" },
  { key: "assigned", title: "Siap Jalan", hint: "Menunggu driver berangkat" },
  { key: "on_the_way", title: "Dalam Perjalanan", hint: "Sedang berjalan" },
  { key: "delivered", title: "Selesai (3 hari)", hint: "Terkirim" },
];

export default function DispatchPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const allowed = me.role === "owner" || me.role === "operational";

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [assigning, setAssigning] = useState<Row | null>(null);
  const [stamp, setStamp] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const since = new Date(Date.now() - 3 * 86400000).toISOString();
    const [a, d] = await Promise.all([
      supabase.from("trips").select(SELECT).in("status", ["draft", "assigned", "on_the_way"]).order("trip_date"),
      supabase.from("trips").select(SELECT).eq("status", "delivered").gte("completed_at", since).order("completed_at", { ascending: false }),
    ]);
    const err = a.error ?? d.error;
    if (err) setError(err.message);
    setRows([...((a.data as unknown as Row[]) ?? []), ...((d.data as unknown as Row[]) ?? [])]);
    setStamp(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }));
    setLoading(false);
  }, [supabase]);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  if (!allowed) return <div className="card p-6 text-sm text-mist-500">Anda tidak punya akses ke halaman ini.</div>;

  const today = new Date().toISOString().slice(0, 10);
  const shown = rows.filter((r) => !date || r.trip_date === date);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Dispatch</h1>
          <p className="mt-1 text-sm text-mist-500">Papan penugasan: tentukan unit dan driver, pantau progres trip.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input !w-44" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Filter tanggal" />
          {date && <button className="btn-ghost" onClick={() => setDate("")}>Semua tanggal</button>}
          <button className="btn-dark" onClick={load} disabled={loading}>
            <RefreshCw className={clsx("h-4 w-4", loading && "animate-spin")} /> Muat ulang{stamp && ` (${stamp})`}
          </button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Gagal memuat: {error}</div>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = shown.filter((r) => r.status === col.key);
          return (
            <div key={col.key} className="rounded-xl bg-mist-200/60 p-3">
              <div className="mb-3 flex items-center justify-between px-1">
                <div>
                  <div className="text-sm font-bold">{col.title}</div>
                  <div className="text-xs text-mist-500">{col.hint}</div>
                </div>
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-brand">{items.length}</span>
              </div>
              <div className="space-y-3">
                {items.length === 0 && !loading && <div className="rounded-lg border border-dashed border-mist-300 p-4 text-center text-xs text-mist-500">Kosong</div>}
                {items.map((r) => (
                  <Card key={r.id} r={r} late={r.trip_date < today && (r.status === "draft" || r.status === "assigned")} onAssign={() => setAssigning(r)} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {assigning && (
        <AssignDialog
          trip={assigning}
          driverLocked={(assigning.allowances ?? []).some((a: Row) => a.status !== "rejected")}
          onClose={() => setAssigning(null)}
          onSaved={() => { setAssigning(null); load(); }}
        />
      )}
    </div>
  );
}

function Card({ r, late, onAssign }: { r: Row; late: boolean; onAssign: () => void }) {
  const stops: Row[] = r.trip_stops ?? [];
  const done = stops.filter((s) => s.status === "delivered" || s.status === "failed").length;
  const pctDone = stops.length ? Math.round((done / stops.length) * 100) : 0;
  const al: Row | undefined = (r.allowances ?? []).find((a: Row) => a.status !== "rejected");
  const alSt = al ? ALLOWANCE_STATUS[al.status] : null;
  const canAssign = r.status === "draft" || r.status === "assigned";

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/trips/${r.id}`} className="font-bold hover:text-brand">{r.trip_no}</Link>
        <span className={clsx("text-xs", late ? "font-semibold text-red-600" : "text-mist-500")}>
          {late && <AlertTriangle className="mr-0.5 inline h-3 w-3" />}{dateID(r.trip_date)}
        </span>
      </div>
      <div className="mt-1 text-sm">{r.customers?.name ?? "Tanpa customer"}</div>
      <div className="text-xs text-mist-500">{r.routes?.name}{r.round_trip ? " (PP)" : ""} - {r.fleet_types?.name}</div>

      <div className="mt-3 space-y-0.5 text-xs">
        <div><span className="text-mist-500">Unit: </span>{r.vehicles?.plate ?? <span className="text-red-600">belum ada</span>}</div>
        <div><span className="text-mist-500">Driver: </span>{r.drivers?.name ?? <span className="text-red-600">belum ada</span>}</div>
      </div>

      {(r.status === "on_the_way" || r.status === "delivered") && (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-xs text-mist-500">
            <span>{stops.length ? `${done}/${stops.length} titik` : `${r.drops} drop`}</span>
            {stops.length > 0 && <span>{pctDone}%</span>}
          </div>
          {stops.length > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-mist-200">
              <div className="h-full bg-brand" style={{ width: `${pctDone}%` }} />
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {alSt ? (
          <span className={clsx("badge", alSt.style)}>{alSt.label}</span>
        ) : r.driver_id && r.status !== "delivered" ? (
          <Link href={`/trips/${r.id}`} className="badge bg-yellow-100 text-yellow-800 hover:bg-yellow-200">Belum ada uang jalan</Link>
        ) : <span />}
        {canAssign && (
          <button className="btn-ghost !px-2.5 !py-1 !text-xs" onClick={onAssign}>
            <UserCheck className="h-3.5 w-3.5" /> {r.status === "draft" ? "Tugaskan" : "Ubah"}
          </button>
        )}
      </div>
    </div>
  );
}
