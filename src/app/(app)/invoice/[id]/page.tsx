"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import DocumentView from "@/components/DocumentView";
import { rp, dateID } from "@/lib/format";
import { INV_STATUS, PAYMENT_METHOD, daysOverdue, type DocData } from "@/lib/docs";
import type { Row } from "@/lib/types";

export default function InvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const isOwner = me.role === "owner";
  const canSeePay = me.role === "owner" || me.role === "operational";
  const [inv, setInv] = useState<Row | null>(null);
  const [items, setItems] = useState<Row[]>([]);
  const [pays, setPays] = useState<Row[]>([]);
  const [company, setCompany] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("transfer");
  const [ref, setRef] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    const [a, b, c, d] = await Promise.all([
      supabase.from("invoices").select("*").eq("id", id).maybeSingle(),
      supabase.from("invoice_items").select("*").eq("invoice_id", id).order("seq"),
      supabase.from("company_profile").select("*").eq("id", 1).maybeSingle(),
      canSeePay ? supabase.from("invoice_payments").select("*").eq("invoice_id", id).order("created_at") : Promise.resolve({ data: [] as Row[], error: null }),
    ]);
    if (a.error) setError(a.error.message);
    setInv(a.data ?? null);
    setItems(b.data ?? []);
    setCompany(c.data ?? null);
    setPays(d.data ?? []);
    setLoading(false);
  }, [supabase, id, canSeePay]);
  useEffect(() => { load(); }, [load]);

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError(""); setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { setError(error.message); return false; }
    await load();
    return true;
  }

  if (loading) return <div className="text-sm text-mist-500">Memuat...</div>;
  if (!inv) return <div className="card p-6 text-sm text-mist-500">Invoice tidak ditemukan.</div>;

  const st = INV_STATUS[inv.status];
  const outstanding = Number(inv.net_receivable) - Number(inv.paid_amount);
  const open = inv.status === "issued" || inv.status === "partial";
  const od = open ? daysOverdue(inv.due_date) : 0;

  const doc: DocData = {
    kind: "invoice", number: inv.inv_no, statusLabel: st.label, issue_date: inv.issue_date,
    second_label: "Jatuh tempo", second_date: inv.due_date, notes: inv.notes, customer: inv.customer_snap ?? {}, company,
    items: items.map((i) => ({ seq: i.seq, description: i.description, qty: Number(i.qty), unit_price: Number(i.unit_price), amount: Number(i.amount) })),
    subtotal: Number(inv.subtotal), ppn_pct: Number(inv.ppn_pct), ppn_amount: Number(inv.ppn_amount),
    pph23_pct: Number(inv.pph23_pct), pph23_amount: Number(inv.pph23_amount), total: Number(inv.total),
  };

  async function pay() {
    const n = Number(amount);
    if (!n || n <= 0) return setError("Isi nominal pembayaran.");
    const ok = await run(() => supabase.rpc("invoice_record_payment", { p_id: id, p_amount: n, p_date: date, p_method: method, p_ref: ref || null, p_note: null }));
    if (ok) { setAmount(""); setRef(""); }
  }

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/invoice" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-700 hover:text-brand"><ArrowLeft className="h-4 w-4" /> Semua invoice</Link>
        <div className="flex items-center gap-2">
          {od > 0 && <span className="badge bg-red-100 text-red-700">Terlambat {od} hari</span>}
          <span className={clsx("badge", st.style)}>{st.label}</span>
        </div>
      </div>
      {error && <div className="no-print mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {inv.status === "void" && <div className="no-print card mb-4 border-red-200 bg-red-50 p-4 text-sm text-red-800">Dibatalkan. Alasan: {inv.void_reason}</div>}

      <div className="no-print mb-4 flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Cetak / PDF</button>
        {isOwner && inv.status === "issued" && (
          <button className="btn-danger" disabled={busy} onClick={() => {
            const r = prompt("Alasan pembatalan invoice (wajib):");
            if (r) run(() => supabase.rpc("invoice_void", { p_id: id, p_reason: r }));
          }}>Batalkan Invoice</button>
        )}
      </div>

      {canSeePay && inv.status !== "void" && (
        <div className="no-print card mb-4 p-4">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-bold">Pembayaran</h2>
            <div className="text-sm text-mist-500">Diterima {rp(inv.paid_amount)} dari {rp(inv.net_receivable)} - sisa <b className="text-ink">{rp(outstanding)}</b></div>
          </div>
          {pays.length > 0 && (
            <table className="mb-3 w-full text-sm">
              <tbody>{pays.map((p) => (
                <tr key={p.id} className="border-b border-mist-200"><td className="py-1.5">{dateID(p.paid_date)}</td><td>{PAYMENT_METHOD[p.method]}</td><td className="text-mist-500">{p.ref}</td><td className="text-right font-medium">{rp(p.amount)}</td></tr>
              ))}</tbody>
            </table>
          )}
          {isOwner && open && (
            <div className="grid gap-2 sm:grid-cols-5">
              <input className="input" type="number" min={1} placeholder="Nominal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="transfer">Transfer</option><option value="cash">Tunai</option><option value="other">Lainnya</option>
              </select>
              <input className="input" placeholder="Referensi" value={ref} onChange={(e) => setRef(e.target.value)} />
              <button className="btn-primary" disabled={busy} onClick={pay}>Catat</button>
            </div>
          )}
          {!isOwner && open && <div className="text-xs text-mist-500">Hanya Owner yang dapat mencatat pembayaran.</div>}
          {isOwner && open && <button className="mt-2 text-xs font-semibold text-brand" onClick={() => setAmount(String(outstanding))}>Isi sisa penuh ({rp(outstanding)})</button>}
        </div>
      )}

      <DocumentView d={doc} />
    </div>
  );
}