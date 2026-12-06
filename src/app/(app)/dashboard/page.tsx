"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calculator, Route as RouteIcon, TrendingUp, Wallet, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, pct, dateID } from "@/lib/format";
import { ROLE_LABEL, TRIP_STATUS, type Row } from "@/lib/types";

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const [trips, setTrips] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  const first = new Date();
  first.setDate(1);
  const monthStart = first.toISOString().slice(0, 10);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("trips")
        .select("id,trip_no,trip_date,status,selling_price,total_cost,margin,customers(name),routes(name)")
        .gte("trip_date", monthStart)
        .neq("status", "cancelled")
        .order("trip_date", { ascending: false });
      setTrips(data ?? []);
      setLoading(false);
    })();
  }, [supabase, monthStart]);

  const rev = trips.reduce((a, t) => a + Number(t.selling_price), 0);
  const cost = trips.reduce((a, t) => a + Number(t.total_cost), 0);
  const margin = rev - cost;
  const marginPct = rev > 0 ? (margin / rev) * 100 : 0;
  const money = me.role !== "driver";
  const monthName = new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" });

  return (
    <div>
      <div className="mb-6">
        <h1>Halo, {me.name}</h1>
        <p className="mt-1 text-sm text-mist-500">Ringkasan operasional {monthName} - {ROLE_LABEL[me.role]}</p>
      </div>

      {me.role === "driver" ? (
        <div className="card p-6 text-sm text-mist-500">
          Aplikasi khusus driver (terima job, update status, upload foto POD) hadir di Fase 2. Untuk saat ini hubungi Operational untuk detail trip.
        </div>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={RouteIcon} label="Trip bulan ini" value={loading ? "-" : String(trips.length)} />
            <Kpi icon={Wallet} label="Omzet (sebelum PPN)" value={loading ? "-" : rp(rev)} />
            <Kpi icon={Truck} label="Total biaya operasional" value={loading ? "-" : rp(cost)} />
            <Kpi icon={TrendingUp} label="Margin" value={loading ? "-" : `${rp(margin)} (${pct(marginPct)})`} accent />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="card overflow-hidden lg:col-span-2">
              <div className="flex items-center justify-between border-b border-mist-200 px-5 py-3">
                <h2 className="font-bold">Trip Terbaru</h2>
                <Link href="/trips" className="flex items-center gap-1 text-sm font-semibold text-brand hover:underline">Lihat semua <ArrowRight className="h-4 w-4" /></Link>
              </div>
              <table className="w-full">
                <tbody>
                  {!loading && trips.length === 0 && <tr><td className="td text-mist-500">Belum ada trip bulan ini.</td></tr>}
                  {trips.slice(0, 6).map((t) => (
                    <tr key={t.id}>
                      <td className="td font-semibold">{t.trip_no}</td>
                      <td className="td">{t.customers?.name ?? "-"}</td>
                      <td className="td">{t.routes?.name ?? "-"}</td>
                      <td className="td whitespace-nowrap">{dateID(t.trip_date)}</td>
                      <td className="td text-xs">{TRIP_STATUS.find((s) => s.value === t.status)?.label}</td>
                      <td className="td text-right font-semibold whitespace-nowrap">{rp(t.margin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card flex flex-col justify-between bg-ink p-6 text-white">
              <div>
                <Calculator className="mb-3 h-8 w-8 text-brand" />
                <h2 className="text-lg font-bold">Hitung trip baru</h2>
                <p className="mt-1 text-sm text-mist-300">Uang jalan, biaya, margin, dan harga saran otomatis dalam satu layar.</p>
              </div>
              <Link href="/kalkulator" className="btn-primary mt-6">Buka Kalkulator</Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, accent }: { icon: any; label: string; value: string; accent?: boolean }) {
  return (
    <div className="card p-5">
      <div className={"mb-3 flex h-10 w-10 items-center justify-center rounded-lg " + (accent ? "bg-brand text-white" : "bg-ink text-brand")}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="text-xs font-semibold uppercase tracking-wide text-mist-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-ink">{value}</div>
    </div>
  );
}
