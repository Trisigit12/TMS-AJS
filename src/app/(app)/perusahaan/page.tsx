"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import type { Row } from "@/lib/types";

const FIELDS: { k: string; l: string; area?: boolean }[] = [
  { k: "name", l: "Nama perusahaan" }, { k: "address", l: "Alamat", area: true }, { k: "phone", l: "Telepon" },
  { k: "email", l: "Email" }, { k: "npwp", l: "NPWP" }, { k: "bank_name", l: "Nama bank" },
  { k: "bank_account", l: "No. rekening" }, { k: "bank_holder", l: "Atas nama rekening" },
  { k: "signer_name", l: "Nama penandatangan" }, { k: "signer_title", l: "Jabatan penandatangan" },
  { k: "footer_note", l: "Catatan kaki dokumen", area: true },
];

export default function PerusahaanPage() {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const isOwner = me.role === "owner";
  const [f, setF] = useState<Row>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from("company_profile").select("*").eq("id", 1).maybeSingle().then(({ data }) => { setF(data ?? {}); setLoading(false); });
  }, [supabase]);

  async function save() {
    setBusy(true); setMsg(null);
    const { id, ...rest } = f;
    const clean: Row = {};
    for (const x of FIELDS) clean[x.k] = (rest[x.k] ?? "").toString().trim() || null;
    if (!clean.name) { setBusy(false); return setMsg({ ok: false, t: "Nama perusahaan wajib diisi." }); }
    const { data, error } = await supabase.from("company_profile").update(clean).eq("id", 1).select();
    setBusy(false);
    if (error) return setMsg({ ok: false, t: error.message });
    if (!data || data.length === 0) return setMsg({ ok: false, t: "Tidak tersimpan. Hanya Owner yang boleh mengubah." });
    setMsg({ ok: true, t: "Tersimpan." });
  }

  if (loading) return <div className="text-sm text-mist-500">Memuat...</div>;
  return (
    <div className="max-w-2xl">
      <h1>Profil Perusahaan</h1>
      <p className="mb-6 mt-1 text-sm text-mist-500">Data ini tampil di proforma dan invoice. Pastikan rekening bank dan NPWP benar sebelum mengirim ke customer.</p>
      <div className="card space-y-4 p-5">
        {FIELDS.map((x) => (
          <div key={x.k}>
            <label className="label">{x.l}</label>
            {x.area
              ? <textarea className="input" rows={3} disabled={!isOwner} value={f[x.k] ?? ""} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />
              : <input className="input" disabled={!isOwner} value={f[x.k] ?? ""} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />}
          </div>
        ))}
        {msg && <div className={"rounded-lg p-3 text-sm " + (msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>{msg.t}</div>}
        {isOwner ? <button className="btn-primary" disabled={busy} onClick={save}>{busy ? "Menyimpan..." : "Simpan"}</button>
          : <div className="text-xs text-mist-500">Hanya Owner yang dapat mengubah.</div>}
      </div>
    </div>
  );
}