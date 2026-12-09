"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { rp, dateID } from "@/lib/format";
import { INV_STATUS, daysOverdue } from "@/lib/docs";
import type { Row } from "@/lib/types";

const TABS = [
  { v: "open", l: "Belum Lunas" },
  { v: "overdue", l: "Jatuh Tempo" },
  { v: "paid", l: "Lunas" },
  { v: "void", l: "Dibatalkan" },
  { v: "all", l: "Semua" },
];

export default function InvoicePage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("open");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("invoices").select("*, customers(name)").order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setRows(data ?? []);
    setLoading(false);
  }, [supabase]);
  useEffect(() => { load(); }, [load]);

  const isOpen = (r: Row) => r.status === "issued" || r.status === "partial";
  const outstanding = (r: Row) => Number(r.net_receivable) - Number(r.paid_amount);
  const shown = rows.filter((r) => {
    if (tab === "all") return true;
    if (tab === "open") return isOpen(r);
    if (tab === "overdue") return isOpen(r) && daysOverdue(r.due_date) > 0;
    return r.status === tab;
  });
  const totalOpen = rows.filter(isOpen).reduce((a, r) => a + outstanding(r), 0);
  const totalOverdue = rows.filter((r) => isOpen(r) && daysOverdue(r.due_date) > 0).reduce((a, r) => a + outstanding(r), 0);

  return (
    <div>
      <div className="mb-6">
        <h1>Invoice</h1>
        <p className="mt-1 text-sm text-mist-500">Terbit otomatis saat customer menyetujui proforma. Piutang dihitung setelah PPh 23 dipotong.</p>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="card p-4"><div className="label">Total piutang berjalan</div><div className="text-xl font-bold">{rp(totalOpen)}</div></div>
        <div className="card p-4"><div className="label">Sudah jatuh tempo</div><div className={clsx("text-xl font-bold", totalOverdue > 0 && "text-red-600")}>{rp(totalOverdue)}</div></div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.v} onClick={() => setTab(t.v)}
            className={clsx("rounded-full px-3 py-1 text-xs font-semibold", tab === t.v ? "bg-ink text-white" : "border border-mist-300 bg-white text-ink-700 hover:bg-mist-100")}>{t.l}</button>
        ))}
      </div>
      {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className="th">No</th><th className="th">Customer</th><th className="th">Terbit</th><th className="th">Jatuh tempo</th><th className="th text-right">Total</th><th className="th text-right">Sisa</th><th className="th">Status</th></tr></thead>
          <tbody>
            {loading ? <tr><td className="td text-mist-500" colSpan={7}>Memuat...</td></tr>
              : shown.length === 0 ? <tr><td className="td text-mist-500" colSpan={7}>Tidak ada invoice.</td></tr>
              : shown.map((r) => {
                const st = INV_STATUS[r.status];
                const od = isOpen(r) ? daysOverdue(r.due_date) : 0;
                return (
                  <tr key={r.id} className="cursor-pointer hover:bg-mist-100" onClick={() => router.push(`/invoice/${r.id}`)}>
                    <td className="td font-semibold"><Link href={`/invoice/${r.id}`}>{r.inv_no}</Link></td>
                    <td className="td">{r.customers?.name}</td>
                    <td className="td">{dateID(r.issue_date)}</td>
                    <td className="td">{dateID(r.due_date)}{od > 0 && <span className="ml-1 text-xs font-semibold text-red-600">+{od} hr</span>}</td>
                    <td className="td text-right">{rp(r.total)}</td>
                    <td className="td text-right font-medium">{isOpen(r) ? rp(outstanding(r)) : "-"}</td>
                    <td className="td"><span className={clsx("badge", st.style)}>{st.label}</span></td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </div>
  );
}