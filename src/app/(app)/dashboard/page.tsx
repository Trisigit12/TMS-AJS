"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Banknote, Calculator, Route as RouteIcon, Send, TrendingUp, Truck, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import Logo from "@/components/Logo";
import { rp, pct, dateID } from "@/lib/format";
import { ROLE_LABEL, type Row } from "@/lib/types";
import { TRIP_STATUS_LABEL } from "@/lib/labels";

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const isOps = me.role === "owner" || me.role === "operational";
  const [trips, setTrips] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [todo, setTodo] = useState({ draft: 0, active: 0, pendingApproval: 0, toSettle: 0 });

  const first = new Date();
  first.setDate(1);
  const monthStart = first.toISOString().slice(0, 10);

  useEffect(() => {
    (async () => {
      const [t, d, a, ap, st] = await Promise.all([
        supabase
          .from("trips")
          .select("id,trip_no,trip_date,status,selling_price,total_cost,margin,customers(name),routes(name)")
          .gte("trip_date", monthStart)
          .neq("status", "cancelled")
          .order("trip_date", { ascending: false }),
        supabase.from("trips").select("id", { count: "exact", head: true }).eq("status", "draft"),
        supabase.from("trips").select("id", { count: "exact", head: true }).in("status", ["assigned", "on_the_way"]),
        supabase.from("allowances").select("id", { count: "exact", head: true }).eq("status", "requested"),
        supabase.from("allowances").select("id", { count: "exact", head: true }).eq("status", "paid"),
      ]);
      setTrips(t.data ?? []);
      setTodo({
        draft: d.count ?? 0,
        active: a.count ?? 0,
        pendingApproval: ap.count ?? 0,
        toSettle: st.count ?? 0,
      });
      setLoading(false);
    })();
  }, [supabase, monthStart]);

  const rev = trips.reduce((a, t) => a + Number(t.selling_price), 0);
  const cost = trips.reduce((a, t) => a + Number(t.total_cost), 0);
  const margin = rev - cost;
  const marginPct = rev > 0 ? (margin / rev) * 100 : 0;
  const monthName = new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" });

  return (
    <div>
      <div className="relative mb-6 overflow-hidden rounded-2xl bg-ink px-6 py-6 text-white shadow-sm sm:px-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(249,115,22,0.22),transparent_60%)]" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-mist-500">Ringkasan {monthName}</p>
            <h1 className="mt-1 text-2xl font-bold !text-white">Halo, {me.name}</h1>
            <p className="mt-1 text-sm text-mist-300">Anda masuk sebagai {ROLE_LABEL[me.role]}.</p>
          </div>
          <Logo className="h-12 sm:h-14" />
        </div>
      </div>

      {isOps && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Todo href="/dispatch" icon={Send} label="Trip belum ditugaskan" value={todo.draft} hot={todo.draft > 0} />
          <Todo href="/dispatch" icon={Truck} label="Trip sedang aktif" value={todo.active} />
          <Todo href="/uang-jalan" icon={Banknote} label="Uang jalan menunggu persetujuan" value={todo.pendingApproval} hot={me.role === "owner" && todo.pendingApproval > 0} />
          <Todo href="/uang-jalan" icon={Wallet} label="Uang jalan belum settlement" value={todo.toSettle} hot={todo.toSettle > 0} />
        </div>
      )}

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
          <div className="overflow-x-auto">
            <table className="w-full">
              <tbody>
                {!loading && trips.length === 0 && <tr><td className="td text-mist-500">Belum ada trip bulan ini.</td></tr>}
                {trips.slice(0, 6).map((t) => (
                  <tr key={t.id} className="hover:bg-mist-100/60">
                    <td className="td font-semibold"><Link href={`/trips/${t.id}`} className="hover:text-brand">{t.trip_no}</Link></td>
                    <td className="td">{t.customers?.name ?? "-"}</td>
                    <td className="td">{t.routes?.name ?? "-"}</td>
                    <td className="td whitespace-nowrap">{dateID(t.trip_date)}</td>
                    <td className="td text-xs">{TRIP_STATUS_LABEL[t.status] ?? t.status}</td>
                    <td className="td text-right font-semibold whitespace-nowrap">{rp(t.margin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

function Todo({ href, icon: Icon, label, value, hot }: { href: string; icon: any; label: string; value: number; hot?: boolean }) {
  return (
    <Link href={href} className={"card flex items-center gap-4 p-4 transition hover:shadow-md " + (hot ? "border-brand ring-1 ring-brand/40" : "")}>
      <div className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-lg font-bold " + (hot ? "bg-brand text-white" : "bg-mist-100 text-ink")}>
        {value}
      </div>
      <div className="flex-1 text-sm font-semibold leading-snug">{label}</div>
      <Icon className="h-4 w-4 text-mist-500" />
    </Link>
  );
}
