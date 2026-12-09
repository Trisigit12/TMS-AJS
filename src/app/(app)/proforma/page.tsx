"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, dateID } from "@/lib/format";
import { PF_STATUS } from "@/lib/docs";
import type { Row } from "@/lib/types";

const TABS = [
  { v: "all", l: "Semua" },
  { v: "draft", l: "Draft" },
  { v: "sent", l: "Menunggu Persetujuan" },
  { v: "approved", l: "Disetujui" },
  { v: "rejected", l: "Ditolak" },
  { v: "cancelled", l: "Dibatalkan" },
];

export default function ProformaPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("proformas")
      .select("*, customers(name), proforma_items(id)")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setRows(data ?? []);
    setLoading(false);
  }, [supabase]);
  useEffect(() => { load(); }, [load]);

  const today = new Date().toISOString().slice(0, 10);
  const effective = (r: Row) => (r.status === "sent" && r.valid_until < today ? "expired" : r.status);
  const shown = rows.filter((r) => tab === "all" || r.status === tab);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Proforma Invoice</h1>
          <p className="mt-1 text-sm text-mist-500">
            Buat proforma dari trip, kirim link ke customer. Begitu customer menyetujui, invoice terbit otomatis.
          </p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Proforma Baru</button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.v} onClick={() => setTab(t.v)}
            className={clsx("rounded-full px-3 py-1 text-xs font-semibold", tab === t.v ? "bg-ink text-white" : "border border-mist-300 bg-white text-ink-700 hover:bg-mist-100")}>
            {t.l} ({t.v === "all" ? rows.length : rows.filter((r) => r.status === t.v).length})
          </button>
        ))}
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr><th className="th">No</th><th className="th">Customer</th><th className="th">Tanggal</th><th className="th">Berlaku s/d</th><th className="th text-right">Total</th><th className="th">Status</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="td text-mist-500" colSpan={6}>Memuat...</td></tr>
            ) : shown.length === 0 ? (
              <tr><td className="td text-mist-500" colSpan={6}>Belum ada proforma.</td></tr>
            ) : shown.map((r) => {
              const st = PF_STATUS[effective(r)] ?? PF_STATUS.draft;
              return (
                <tr key={r.id} className="cursor-pointer hover:bg-mist-100" onClick={() => router.push(`/proforma/${r.id}`)}>
                  <td className="td font-semibold"><Link href={`/proforma/${r.id}`}>{r.pf_no}</Link></td>
                  <td className="td">{r.customers?.name}</td>
                  <td className="td">{dateID(r.issue_date)}</td>
                  <td className="td">{dateID(r.valid_until)}</td>
                  <td className="td text-right font-medium">{rp(r.total)}</td>
                  <td className="td"><span className={clsx("badge", st.style)}>{st.label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {creating && <CreateDialog onClose={() => setCreating(false)} onCreated={(id) => router.push(`/proforma/${id}`)} canCreate={!!me} />}
    </div>
  );
}

function CreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void; canCreate: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const [customers, setCustomers] = useState<Row[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [trips, setTrips] = useState<Row[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [validDays, setValidDays] = useState(7);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.from("customers").select("id,name").order("name").then(({ data }) => setCustomers(data ?? []));
  }, [supabase]);

  useEffect(() => {
    setPicked(new Set());
    setTrips([]);
    if (!customerId) return;
    let alive = true;
    setLoadingTrips(true);
    (async () => {
      const [t, used] = await Promise.all([
        supabase.from("trips").select("id,trip_no,trip_date,selling_price,status,routes(name),fleet_types(name)")
          .eq("customer_id", customerId).in("status", ["assigned", "on_the_way", "delivered"]).order("trip_date", { ascending: false }),
        supabase.from("proforma_items").select("trip_id").eq("active", true).not("trip_id", "is", null),
      ]);
      if (!alive) return;
      if (t.error || used.error) setError((t.error ?? used.error)!.message);
      const usedIds = new Set((used.data ?? []).map((x: Row) => x.trip_id));
      setTrips((t.data ?? []).filter((x: Row) => !usedIds.has(x.id)));
      setLoadingTrips(false);
    })();
    return () => { alive = false; };
  }, [customerId, supabase]);

  const total = trips.filter((t) => picked.has(t.id)).reduce((a, t) => a + Number(t.selling_price), 0);

  async function create() {
    setError("");
    setBusy(true);
    const { data, error } = await supabase.rpc("proforma_create", {
      p_customer: customerId, p_trip_ids: Array.from(picked), p_valid_days: validDays, p_notes: notes || null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    onCreated(data as string);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Proforma Baru</h2>
          <button onClick={onClose} aria-label="Tutup"><X className="h-5 w-5" /></button>
        </div>
        <label className="label">Customer</label>
        <select className="input mb-4" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
          <option value="">- pilih customer -</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>

        {customerId && (
          <>
            <div className="label">Trip yang bisa ditagih (sudah ditugaskan / terkirim, belum masuk proforma)</div>
            <div className="mb-4 max-h-64 overflow-y-auto rounded-lg border border-mist-200">
              {loadingTrips ? <div className="p-3 text-sm text-mist-500">Memuat...</div>
                : trips.length === 0 ? <div className="p-3 text-sm text-mist-500">Tidak ada trip yang bisa ditagih untuk customer ini.</div>
                : trips.map((t) => (
                  <label key={t.id} className="flex cursor-pointer items-center gap-3 border-b border-mist-200 px-3 py-2 text-sm last:border-0 hover:bg-mist-100">
                    <input type="checkbox" checked={picked.has(t.id)}
                      onChange={() => setPicked((p) => { const n = new Set(p); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n; })} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{t.trip_no} <span className="font-normal text-mist-500">- {dateID(t.trip_date)}</span></div>
                      <div className="truncate text-xs text-mist-500">{t.routes?.name} - {t.fleet_types?.name}</div>
                    </div>
                    <div className="font-medium">{rp(t.selling_price)}</div>
                  </label>
                ))}
            </div>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Berlaku (hari)</label>
                <input className="input" type="number" min={1} max={60} value={validDays} onChange={(e) => setValidDays(Math.max(1, Number(e.target.value) || 1))} />
              </div>
              <div>
                <label className="label">Catatan (opsional)</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
          </>
        )}

        {error && <div className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        <div className="flex items-center justify-between">
          <div className="text-sm text-mist-500">{picked.size} trip - subtotal {rp(total)} (pajak dihitung otomatis)</div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={onClose}>Batal</button>
            <button className="btn-primary" disabled={busy || picked.size === 0} onClick={create}>{busy ? "Membuat..." : "Buat Draft"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}