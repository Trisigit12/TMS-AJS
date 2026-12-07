"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Role, Row } from "@/lib/types";

// Tombol aksi sesuai status uang jalan dan role. Semua perubahan lewat fungsi RPC di database,
// yang memeriksa ulang role dan status, jadi UI ini hanya kemudahan, bukan satu-satunya pagar.
export default function AllowanceActions({ a, role, onChanged }: { a: Row; role: Role; onChanged: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState<null | "reject" | "pay" | "settle">(null);
  const [text, setText] = useState("");
  const [fuel, setFuel] = useState("");
  const [toll, setToll] = useState("");
  const [other, setOther] = useState("");

  async function call(fn: string, args: Row) {
    setBusy(true);
    setErr("");
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    setModal(null);
    setText("");
    onChanged();
  }

  const isOwner = role === "owner";
  const isOps = role === "owner" || role === "operational";

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {a.status === "requested" && isOwner && (
          <>
            <button className="btn-primary !px-3 !py-1.5" disabled={busy} onClick={() => call("allowance_approve", { p_id: a.id })}>Setujui</button>
            <button className="btn-danger !px-3 !py-1.5" disabled={busy} onClick={() => { setErr(""); setModal("reject"); }}>Tolak</button>
          </>
        )}
        {a.status === "requested" && !isOwner && <span className="text-xs text-mist-500">Menunggu persetujuan Owner</span>}
        {a.status === "approved" && isOps && (
          <button className="btn-primary !px-3 !py-1.5" disabled={busy} onClick={() => { setErr(""); setModal("pay"); }}>Cairkan</button>
        )}
        {a.status === "paid" && isOps && (
          <button className="btn-dark !px-3 !py-1.5" disabled={busy} onClick={() => { setErr(""); setModal("settle"); }}>Settlement</button>
        )}
      </div>
      {err && !modal && <p className="mt-1 text-xs text-red-600">{err}</p>}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 text-left">
          <div className="absolute inset-0 bg-black/50" onClick={() => setModal(null)} />
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-mist-200 px-5 py-4">
              <h3 className="text-lg font-bold">
                {modal === "reject" ? "Tolak Uang Jalan" : modal === "pay" ? "Cairkan Uang Jalan" : "Settlement Uang Jalan"}
              </h3>
              <button onClick={() => setModal(null)} aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-5">
              {modal === "reject" && (
                <div>
                  <label className="label">Alasan penolakan *</label>
                  <textarea className="input min-h-[72px]" value={text} onChange={(e) => setText(e.target.value)} />
                </div>
              )}
              {modal === "pay" && (
                <div>
                  <label className="label">{a.method === "transfer" ? "No. referensi transfer" : "Catatan serah terima"}</label>
                  <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={a.method === "transfer" ? "contoh: BCA 1234" : "contoh: diserahkan di kantor"} />
                </div>
              )}
              {modal === "settle" && (
                <>
                  <p className="text-sm text-mist-500">Isi pengeluaran aktual driver sesuai struk dan nota. Selisih terhadap uang yang dicairkan dihitung otomatis.</p>
                  <div className="grid grid-cols-3 gap-3">
                    <div><label className="label">BBM</label><input className="input" type="number" min={0} value={fuel} onChange={(e) => setFuel(e.target.value)} /></div>
                    <div><label className="label">Tol</label><input className="input" type="number" min={0} value={toll} onChange={(e) => setToll(e.target.value)} /></div>
                    <div><label className="label">Lain-lain</label><input className="input" type="number" min={0} value={other} onChange={(e) => setOther(e.target.value)} /></div>
                  </div>
                  <div>
                    <label className="label">Catatan</label>
                    <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
                  </div>
                </>
              )}
              {err && <p className="text-sm text-red-600">{err}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-mist-200 p-4">
              <button className="btn-ghost" onClick={() => setModal(null)}>Batal</button>
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() => {
                  if (modal === "reject") call("allowance_reject", { p_id: a.id, p_reason: text });
                  else if (modal === "pay") call("allowance_pay", { p_id: a.id, p_ref: text || null });
                  else call("allowance_settle", { p_id: a.id, p_fuel: Number(fuel) || 0, p_toll: Number(toll) || 0, p_other: Number(other) || 0, p_notes: text || null });
                }}
              >
                {busy ? "Memproses..." : "Konfirmasi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
