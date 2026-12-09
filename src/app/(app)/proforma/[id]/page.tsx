"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Copy, MessageCircle, Printer, Send, Plus, Trash2, Check } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import DocumentView from "@/components/DocumentView";
import { rp, dateTimeID } from "@/lib/format";
import { PF_STATUS, publicLink, whatsappLink, type DocData } from "@/lib/docs";
import type { Row } from "@/lib/types";

type Item = { trip_id: string | null; description: string; qty: number; unit_price: number };

export default function ProformaDetail() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const [p, setP] = useState<Row | null>(null);
  const [items, setItems] = useState<Row[]>([]);
  const [company, setCompany] = useState<Row | null>(null);
  const [inv, setInv] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // draft editing
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Item[]>([]);
  const [validUntil, setValidUntil] = useState("");
  const [term, setTerm] = useState(30);
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    const [a, b, c, d] = await Promise.all([
      supabase.from("proformas").select("*").eq("id", id).maybeSingle(),
      supabase.from("proforma_items").select("*").eq("proforma_id", id).order("seq"),
      supabase.from("company_profile").select("*").eq("id", 1).maybeSingle(),
      supabase.from("invoices").select("id,inv_no").eq("proforma_id", id).maybeSingle(),
    ]);
    if (a.error) setError(a.error.message);
    setP(a.data ?? null);
    setItems(b.data ?? []);
    setCompany(c.data ?? null);
    setInv(d.data ?? null);
    setLoading(false);
  }, [supabase, id]);
  useEffect(() => { load(); }, [load]);

  // Realtime: kalau customer menyetujui saat halaman terbuka, status langsung berubah
  useEffect(() => {
    const ch = supabase.channel("pf-" + id)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "proformas", filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [supabase, id, load]);

  function startEdit() {
    if (!p) return;
    setDraft(items.map((i) => ({ trip_id: i.trip_id, description: i.description, qty: Number(i.qty), unit_price: Number(i.unit_price) })));
    setValidUntil(p.valid_until);
    setTerm(p.term_days);
    setNotes(p.notes ?? "");
    setEditing(true);
  }

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError("");
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { setError(error.message); return false; }
    await load();
    return true;
  }

  async function save() {
    const ok = await run(() => supabase.rpc("proforma_save", {
      p_id: id, p_valid_until: validUntil, p_term_days: term, p_notes: notes, p_items: draft,
    }));
    if (ok) setEditing(false);
  }

  async function copyLink() {
    if (!p) return;
    try { await navigator.clipboard.writeText(publicLink(p.token)); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt("Salin link ini:", publicLink(p.token)); }
  }

  if (loading) return <div className="text-sm text-mist-500">Memuat...</div>;
  if (!p) return <div className="card p-6 text-sm text-mist-500">Proforma tidak ditemukan.</div>;

  const today = new Date().toISOString().slice(0, 10);
  const effStatus = p.status === "sent" && p.valid_until < today ? "expired" : p.status;
  const st = PF_STATUS[effStatus] ?? PF_STATUS.draft;
  const link = publicLink(p.token);
  const snap = p.customer_snap ?? {};
  const waText = `Yth. ${snap.pic || snap.name},\n\nBerikut proforma invoice ${p.pf_no} dari ${company?.name ?? "PT Ada Jalan Saudara"} sebesar ${rp(p.total)}. Mohon ditinjau dan disetujui melalui link berikut (berlaku sampai ${p.valid_until}):\n${link}\n\nTerima kasih.`;

  const doc: DocData = {
    kind: "proforma", number: p.pf_no, statusLabel: st.label, issue_date: p.issue_date,
    second_label: "Berlaku sampai", second_date: p.valid_until, term_days: p.term_days, notes: p.notes,
    customer: snap, company,
    items: items.map((i) => ({ seq: i.seq, description: i.description, qty: Number(i.qty), unit_price: Number(i.unit_price), amount: Number(i.amount) })),
    subtotal: Number(p.subtotal), ppn_pct: Number(p.ppn_pct), ppn_amount: Number(p.ppn_amount),
    pph23_pct: Number(p.pph23_pct), pph23_amount: Number(p.pph23_amount), total: Number(p.total),
  };

  const draftSub = draft.reduce((a, i) => a + Math.round(i.qty * i.unit_price), 0);

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/proforma" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-700 hover:text-brand"><ArrowLeft className="h-4 w-4" /> Semua proforma</Link>
        <span className={clsx("badge", st.style)}>{st.label}</span>
      </div>

      {error && <div className="no-print mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {p.status === "rejected" && (
        <div className="no-print card mb-4 border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Ditolak oleh <b>{p.response_name}</b> pada {dateTimeID(p.responded_at)}. Alasan: {p.response_note}
        </div>
      )}
      {p.status === "approved" && (
        <div className="no-print card mb-4 border-green-200 bg-green-50 p-4 text-sm text-green-800">
          Disetujui oleh <b>{p.response_name}</b> pada {dateTimeID(p.responded_at)}.{" "}
          {inv && <Link href={`/invoice/${inv.id}`} className="font-semibold underline">Lihat invoice {inv.inv_no}</Link>}
        </div>
      )}

      <div className="no-print mb-4 flex flex-wrap gap-2">
        {p.status === "draft" && !editing && <>
          <button className="btn-ghost" onClick={startEdit}>Edit item</button>
          <button className="btn-primary" disabled={busy} onClick={() => confirm("Kirim proforma? Setelah dikirim tidak bisa diedit.") && run(() => supabase.rpc("proforma_send", { p_id: id }))}>
            <Send className="h-4 w-4" /> Tandai Terkirim & Buka Link
          </button>
        </>}
        {(p.status === "sent" || p.status === "approved" || p.status === "rejected") && <>
          <button className="btn-ghost" onClick={copyLink}>{copied ? <><Check className="h-4 w-4" /> Tersalin</> : <><Copy className="h-4 w-4" /> Salin link customer</>}</button>
          {p.status === "sent" && snap.phone && (
            <a className="btn-dark" href={whatsappLink(snap.phone, waText)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> Kirim via WhatsApp</a>
          )}
          {p.status === "sent" && snap.email && (
            <a className="btn-ghost" href={`mailto:${snap.email}?subject=${encodeURIComponent("Proforma Invoice " + p.pf_no)}&body=${encodeURIComponent(waText)}`}>Kirim via Email</a>
          )}
        </>}
        {(p.status === "draft" || p.status === "sent") && (
          <button className="btn-danger" disabled={busy} onClick={() => {
            const r = prompt("Alasan pembatalan (opsional):");
            if (r !== null) run(() => supabase.rpc("proforma_cancel", { p_id: id, p_reason: r }));
          }}>Batalkan</button>
        )}
        <button className="btn-ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Cetak / PDF</button>
      </div>

      {p.status === "sent" && (
        <div className="no-print card mb-4 p-3 text-sm text-ink-700">
          Link untuk customer (tanpa login): <span className="break-all font-mono text-xs">{link}</span>
          <div className="mt-1 text-xs text-mist-500">Siapa pun yang memegang link ini bisa menyetujui. Kirim hanya ke kontak customer yang benar.</div>
        </div>
      )}

      {editing ? (
        <div className="no-print card mb-4 p-4">
          <h2 className="mb-3 font-bold">Edit Draft</h2>
          <div className="mb-3 grid gap-3 sm:grid-cols-3">
            <div><label className="label">Berlaku sampai</label><input type="date" className="input" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></div>
            <div><label className="label">Termin (hari)</label><input type="number" min={0} className="input" value={term} onChange={(e) => setTerm(Number(e.target.value) || 0)} /></div>
            <div><label className="label">Catatan</label><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
          <div className="space-y-2">
            {draft.map((it, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                <input className="input col-span-12 sm:col-span-6" value={it.description} placeholder="Deskripsi" onChange={(e) => setDraft((d) => d.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
                <input className="input col-span-3 sm:col-span-1" type="number" min={0} step="any" value={it.qty} onChange={(e) => setDraft((d) => d.map((x, j) => j === i ? { ...x, qty: Number(e.target.value) } : x))} />
                <input className="input col-span-7 sm:col-span-4" type="number" min={0} value={it.unit_price} onChange={(e) => setDraft((d) => d.map((x, j) => j === i ? { ...x, unit_price: Number(e.target.value) } : x))} />
                <button className="col-span-2 sm:col-span-1 text-red-600" aria-label="Hapus" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}><Trash2 className="mx-auto h-4 w-4" /></button>
              </div>
            ))}
          </div>
          <button className="btn-ghost mt-3" onClick={() => setDraft((d) => [...d, { trip_id: null, description: "", qty: 1, unit_price: 0 }])}><Plus className="h-4 w-4" /> Tambah baris (mis. biaya inap, bongkar)</button>
          <div className="mt-4 flex items-center justify-between">
            <div className="text-sm text-mist-500">Subtotal {rp(draftSub)} (pajak dihitung ulang saat disimpan)</div>
            <div className="flex gap-2">
              <button className="btn-ghost" onClick={() => setEditing(false)}>Batal</button>
              <button className="btn-primary" disabled={busy} onClick={save}>{busy ? "Menyimpan..." : "Simpan"}</button>
            </div>
          </div>
        </div>
      ) : null}

      <DocumentView d={doc} />
    </div>
  );
}