"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, XCircle, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import DocumentView from "@/components/DocumentView";
import { PF_STATUS, type DocData } from "@/lib/docs";
import { rp, dateTimeID } from "@/lib/format";

// Halaman publik untuk customer: tanpa login, hanya dengan token rahasia di link.
export default function PublicProforma() {
  const { token } = useParams<{ token: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<any>(undefined); // undefined=loading, null=tidak ada
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"approve" | "reject" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const { data, error } = await supabase.rpc("public_get_proforma", { p_token: token });
    if (error) { setError(error.message); setData(null); } else setData(data);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [token]);

  async function submit() {
    if (!mode) return;
    setError("");
    if (!name.trim()) return setError("Nama Anda wajib diisi.");
    if (mode === "reject" && !note.trim()) return setError("Mohon tulis alasan penolakan.");
    setBusy(true);
    const { error } = await supabase.rpc("public_respond_proforma", { p_token: token, p_action: mode, p_name: name, p_note: note || null });
    setBusy(false);
    if (error) { setError(error.message); await load(); return; }
    setMode(null);
    await load();
  }

  if (data === undefined) return <Shell><div className="p-10 text-center text-sm text-mist-500">Memuat...</div></Shell>;
  if (data === null) return (
    <Shell><div className="card mx-auto max-w-md p-8 text-center">
      <XCircle className="mx-auto h-10 w-10 text-mist-500" />
      <h1 className="mt-3 text-lg">Link tidak ditemukan</h1>
      <p className="mt-1 text-sm text-mist-500">Link salah, belum dikirim, atau proforma sudah dibatalkan. Hubungi PT Ada Jalan Saudara.</p>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div></Shell>
  );

  const st = PF_STATUS[data.status] ?? PF_STATUS.draft;
  const doc: DocData = {
    kind: "proforma", number: data.number, statusLabel: st.label, issue_date: data.issue_date,
    second_label: "Berlaku sampai", second_date: data.valid_until, term_days: data.term_days, notes: data.notes,
    customer: data.customer, company: data.company,
    items: data.items, subtotal: data.subtotal, ppn_pct: data.ppn_pct, ppn_amount: data.ppn_amount,
    pph23_pct: data.pph23_pct, pph23_amount: data.pph23_amount, total: data.total,
  };

  return (
    <Shell>
      <div className="mx-auto max-w-3xl space-y-4">
        {data.status === "approved" && (
          <div className="no-print card flex items-start gap-3 border-green-200 bg-green-50 p-4 text-sm text-green-800">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div>Proforma ini sudah disetujui oleh <b>{data.response_name}</b> ({dateTimeID(data.responded_at)}). {data.invoice_no && <>Invoice <b>{data.invoice_no}</b> telah diterbitkan dan akan dikirim oleh tim kami.</>}</div>
          </div>
        )}
        {data.status === "rejected" && (
          <div className="no-print card flex items-start gap-3 border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>Proforma ini ditolak oleh <b>{data.response_name}</b> ({dateTimeID(data.responded_at)}). Alasan: {data.response_note}</div>
          </div>
        )}
        {data.status === "expired" && (
          <div className="no-print card border-red-200 bg-red-50 p-4 text-sm text-red-800">Proforma ini sudah kedaluwarsa. Hubungi PT Ada Jalan Saudara untuk proforma baru.</div>
        )}

        <DocumentView d={doc} />

        {data.status === "sent" && (
          <div className="no-print card p-5">
            {!mode ? (
              <>
                <div className="mb-3 text-sm text-ink-700">Mohon tinjau rincian di atas. Dengan menyetujui, invoice sebesar <b>{rp(data.total)}</b> akan diterbitkan.</div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-primary" onClick={() => { setMode("approve"); setError(""); }}><CheckCircle2 className="h-4 w-4" /> Setujui Proforma</button>
                  <button className="btn-danger" onClick={() => { setMode("reject"); setError(""); }}>Tolak</button>
                  <button className="btn-ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Cetak</button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="font-bold">{mode === "approve" ? "Konfirmasi persetujuan" : "Tolak proforma"}</div>
                <div><label className="label">Nama Anda</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap penyetuju" /></div>
                <div><label className="label">{mode === "approve" ? "Catatan (opsional)" : "Alasan penolakan"}</label><textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></div>
                {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
                <div className="flex gap-2">
                  <button className={mode === "approve" ? "btn-primary" : "btn-dark"} disabled={busy} onClick={submit}>{busy ? "Memproses..." : mode === "approve" ? "Ya, Setujui" : "Kirim Penolakan"}</button>
                  <button className="btn-ghost" disabled={busy} onClick={() => { setMode(null); setError(""); }}>Kembali</button>
                </div>
              </div>
            )}
            {!mode && error && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          </div>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-mist-100 px-3 py-6 sm:px-6">{children}</div>;
}