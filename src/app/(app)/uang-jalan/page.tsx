"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, dateID, dateTimeID } from "@/lib/format";
import { ALLOWANCE_STATUS, PAY_METHOD } from "@/lib/labels";
import type { Row } from "@/lib/types";
import AllowanceActions from "@/components/trip/AllowanceActions";
import { allowanceBalance } from "@/components/trip/AllowancePanel";

const TABS = [
  { value: "open", label: "Perlu Tindakan" },
  { value: "requested", label: "Menunggu Persetujuan" },
  { value: "approved", label: "Siap Dicairkan" },
  { value: "paid", label: "Belum Settlement" },
  { value: "settled", label: "Selesai" },
  { value: "rejected", label: "Ditolak" },
  { value: "all", label: "Semua" },
];

export default function UangJalanPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const allowed = me.role === "owner" || me.role === "operational";

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("open");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("allowances")
      .select("*, trips(id,trip_no,trip_date,uang_jalan,routes(name),customers(name)), drivers(name)")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setRows(data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  if (!allowed) return <div className="card p-6 text-sm text-mist-500">Anda tidak punya akses ke halaman ini.</div>;

  const sum = (st: string) => rows.filter((r) => r.status === st).reduce((a, r) => a + Number(r.amount), 0);
  const cnt = (st: string) => rows.filter((r) => r.status === st).length;

  const shown = rows.filter((r) => {
    if (tab === "all") return true;
    if (tab === "open") return ["requested", "approved", "paid"].includes(r.status);
    return r.status === tab;
  });

  return (
    <div>
      <div className="mb-6">
        <h1>Uang Jalan</h1>
        <p className="mt-1 text-sm text-mist-500">Pengajuan, persetujuan Owner, pencairan, dan settlement uang jalan driver.</p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Sum label="Menunggu persetujuan" n={cnt("requested")} v={sum("requested")} hot={me.role === "owner" && cnt("requested") > 0} />
        <Sum label="Disetujui, belum dicairkan" n={cnt("approved")} v={sum("approved")} hot={cnt("approved") > 0} />
        <Sum label="Di tangan driver (belum settlement)" n={cnt("paid")} v={sum("paid")} />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.value} onClick={() => setTab(t.value)}
            className={clsx("rounded-full px-3 py-1 text-xs font-semibold", tab === t.value ? "bg-ink text-white" : "border border-mist-300 bg-white text-ink-700 hover:bg-mist-100")}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        {error && <div className="p-4 text-sm text-red-600">Gagal memuat: {error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Trip</th><th className="th">Driver</th><th className="th">Rute</th>
                <th className="th text-right">Nominal</th><th className="th">Metode</th><th className="th">Status</th>
                <th className="th">Diajukan</th><th className="th">Aksi / Hasil</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td className="td text-mist-500" colSpan={8}>Memuat...</td></tr>}
              {!loading && shown.length === 0 && <tr><td className="td text-mist-500" colSpan={8}>Tidak ada data.</td></tr>}
              {shown.map((r) => {
                const st = ALLOWANCE_STATUS[r.status];
                const bal = allowanceBalance(r);
                return (
                  <tr key={r.id} className="align-top">
                    <td className="td font-semibold whitespace-nowrap">
                      <Link href={`/trips/${r.trips?.id}`} className="hover:text-brand">{r.trips?.trip_no}</Link>
                      <div className="text-xs font-normal text-mist-500">{dateID(r.trips?.trip_date)}</div>
                    </td>
                    <td className="td">{r.drivers?.name ?? "-"}</td>
                    <td className="td">{r.trips?.routes?.name ?? "-"}<div className="text-xs text-mist-500">{r.trips?.customers?.name}</div></td>
                    <td className="td text-right whitespace-nowrap font-semibold">{rp(r.amount)}</td>
                    <td className="td">{PAY_METHOD[r.method]}</td>
                    <td className="td whitespace-nowrap">
                      <span className={clsx("badge", st?.style)}>{st?.label}</span>
                      {r.status === "paid" && r.received_at && <div className="mt-1 text-xs text-green-700">Diterima driver</div>}
                    </td>
                    <td className="td whitespace-nowrap text-xs text-mist-500">{dateTimeID(r.requested_at)}</td>
                    <td className="td">
                      {r.status === "settled" ? (
                        <span className={clsx("text-xs font-semibold", bal >= 0 ? "text-green-700" : "text-red-600")}>
                          {bal >= 0 ? `Sisa ${rp(bal)} kembali ke perusahaan` : `Kurang ${rp(-bal)} dibayar perusahaan`}
                        </span>
                      ) : r.status === "rejected" ? (
                        <span className="text-xs text-red-600">{r.reject_reason}</span>
                      ) : (
                        <AllowanceActions a={r} role={me.role} onChanged={load} />
                      )}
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

function Sum({ label, n, v, hot }: { label: string; n: number; v: number; hot?: boolean }) {
  return (
    <div className={clsx("card p-5", hot && "border-brand ring-1 ring-brand/40")}>
      <div className="text-xs font-semibold uppercase tracking-wide text-mist-500">{label}</div>
      <div className="mt-1 text-2xl font-bold">{rp(v)}</div>
      <div className="text-xs text-mist-500">{n} pengajuan</div>
    </div>
  );
}
