"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ChevronRight, RefreshCw, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchDriverPayload, type DriverTrip, type FetchResult } from "@/lib/driver";
import { dateID, dateTimeID, rp } from "@/lib/format";
import { ALLOWANCE_STATUS, TRIP_STATUS_LABEL, TRIP_STATUS_STYLE } from "@/lib/labels";

export default function DriverHome() {
  const supabase = useMemo(() => createClient(), []);
  const [res, setRes] = useState<FetchResult | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setRes(await fetchDriverPayload(supabase));
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  if (!res) return <div className="py-10 text-center text-sm text-mist-500">Memuat tugas...</div>;

  if (!res.linked || (!res.payload && !res.error)) {
    return (
      <div className="card p-5 text-sm">
        <div className="mb-1 font-bold">Akun belum ditautkan</div>
        <p className="text-mist-500">Akun ini belum dihubungkan ke data Driver. Minta Operational untuk memilih akun Anda di Master Data &gt; Driver.</p>
      </div>
    );
  }
  if (!res.payload) {
    return (
      <div className="card p-5 text-sm">
        <div className="mb-1 font-bold text-red-600">Gagal memuat tugas</div>
        <p className="text-mist-500">{res.error}</p>
        <button className="btn-primary mt-3" onClick={load}>Coba lagi</button>
      </div>
    );
  }

  const trips = res.payload.trips;
  const active = trips.filter((t) => t.status !== "delivered");
  const done = trips.filter((t) => t.status === "delivered");

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="!text-xl">Tugas Saya</h1>
          {res.offline && res.cachedAt && <p className="text-xs text-yellow-700">Data offline, terakhir {dateTimeID(res.cachedAt)}</p>}
        </div>
        <button className="btn-ghost !px-3 !py-1.5" onClick={load} disabled={loading}>
          <RefreshCw className={clsx("h-4 w-4", loading && "animate-spin")} /> Muat ulang
        </button>
      </div>

      {active.length === 0 && (
        <div className="card flex flex-col items-center p-8 text-center">
          <Truck className="mb-2 h-8 w-8 text-mist-300" />
          <div className="font-semibold">Belum ada tugas</div>
          <p className="mt-1 text-sm text-mist-500">Tugas baru muncul di sini setelah Operational mengirimkan penugasan. Tekan Muat ulang untuk memeriksa.</p>
        </div>
      )}

      <div className="space-y-3">
        {active.map((t) => <TripCard key={t.id} t={t} />)}
      </div>

      {done.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-mist-500">Selesai 7 hari terakhir</h2>
          <div className="space-y-3 opacity-80">
            {done.map((t) => <TripCard key={t.id} t={t} />)}
          </div>
        </>
      )}
    </div>
  );
}

function TripCard({ t }: { t: DriverTrip }) {
  const doneStops = t.stops.filter((s) => s.status === "delivered" || s.status === "failed").length;
  const al = t.allowance;
  const alSt = al ? ALLOWANCE_STATUS[al.status] : null;
  return (
    <Link href={`/driver/${t.id}`} className="card block p-4 active:bg-mist-100">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-bold">{t.trip_no}</div>
          <div className="text-xs text-mist-500">{dateID(t.trip_date)}</div>
        </div>
        <span className={clsx("badge", TRIP_STATUS_STYLE[t.status])}>{TRIP_STATUS_LABEL[t.status]}</span>
      </div>
      <div className="mt-2 text-sm font-semibold">{t.route_name ?? "-"}{t.round_trip ? " (PP)" : ""}</div>
      <div className="text-xs text-mist-500">{t.customer ?? "Tanpa customer"} - {t.fleet}{t.plate ? ` - ${t.plate}` : ""}</div>
      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="text-mist-500">{t.stops.length ? `${doneStops}/${t.stops.length} titik selesai` : "1 tujuan"}</span>
        {al && alSt && (
          <span className={clsx("badge", alSt.style)}>{rp(al.amount)}: {alSt.label}</span>
        )}
        <ChevronRight className="h-4 w-4 text-mist-500" />
      </div>
    </Link>
  );
}
