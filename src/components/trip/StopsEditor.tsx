"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, MapPin, Pencil, Phone, Plus, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { STOP_STATUS, mapsLink, telLink } from "@/lib/labels";
import { dateTimeID, num } from "@/lib/format";
import type { Role, Row } from "@/lib/types";

type Props = {
  tripId: string;
  tripStatus: string;
  stops: Row[];
  role: Role;
  drops: number;
  onChanged: () => void;
};

const EMPTY = { name: "", address: "", contact_name: "", contact_phone: "", cargo: "", weight_kg: "" };

export default function StopsEditor({ tripId, tripStatus, stops, role, drops, onChanged }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const editable = tripStatus !== "delivered" && tripStatus !== "cancelled";
  const canOverride = (role === "owner" || role === "operational") && tripStatus !== "cancelled";

  const [form, setForm] = useState<Row | null>(null); // null = tertutup
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  function openNew() {
    setEditId(null);
    setForm({ ...EMPTY });
    setErr("");
  }
  function openEdit(s: Row) {
    setEditId(s.id);
    setForm({
      name: s.name ?? "", address: s.address ?? "", contact_name: s.contact_name ?? "",
      contact_phone: s.contact_phone ?? "", cargo: s.cargo ?? "", weight_kg: s.weight_kg ?? "",
    });
    setErr("");
  }

  async function save() {
    if (!form) return;
    if (!String(form.name).trim()) {
      setErr("Nama titik / penerima wajib diisi.");
      return;
    }
    const payload = {
      name: String(form.name).trim(),
      address: String(form.address).trim() || null,
      contact_name: String(form.contact_name).trim() || null,
      contact_phone: String(form.contact_phone).trim() || null,
      cargo: String(form.cargo).trim() || null,
      weight_kg: form.weight_kg === "" ? null : Number(form.weight_kg),
    };
    setBusy(true);
    setErr("");
    const res = editId
      ? await supabase.from("trip_stops").update(payload).eq("id", editId)
      : await supabase.from("trip_stops").insert({ ...payload, trip_id: tripId, seq: stops.length + 1 });
    setBusy(false);
    if (res.error) {
      setErr(res.error.message);
      return;
    }
    setForm(null);
    onChanged();
  }

  async function remove(s: Row) {
    if (!confirm(`Hapus titik "${s.name}"?`)) return;
    const { error } = await supabase.from("trip_stops").delete().eq("id", s.id);
    if (error) alert(error.message);
    else onChanged();
  }

  async function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= stops.length) return;
    const order = [...stops];
    [order[i], order[j]] = [order[j], order[i]];
    setBusy(true);
    const ups = order
      .map((s, idx) => ({ s, seq: idx + 1 }))
      .filter((x) => x.s.seq !== x.seq)
      .map((x) => supabase.from("trip_stops").update({ seq: x.seq }).eq("id", x.s.id));
    const results = await Promise.all(ups);
    setBusy(false);
    const bad = results.find((r) => r.error);
    if (bad?.error) alert(bad.error.message);
    onChanged();
  }

  async function setStatus(s: Row, status: string) {
    const patch: Row = { status };
    if (status === "pending") {
      patch.arrived_at = null;
      patch.delivered_at = null;
    }
    const { error } = await supabase.from("trip_stops").update(patch).eq("id", s.id);
    if (error) alert(error.message);
    else onChanged();
  }

  const mismatch = stops.length > 0 && stops.length !== drops;

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-5 py-3">
        <div>
          <h2 className="font-bold">Titik Drop (Multidrop)</h2>
          <p className="text-xs text-mist-500">Urutan titik = urutan kunjungan driver.</p>
        </div>
        {editable && (
          <button className="btn-primary !px-3 !py-1.5" onClick={openNew}><Plus className="h-4 w-4" /> Tambah Titik</button>
        )}
      </div>

      {mismatch && (
        <div className="border-b border-brand-100 bg-brand-50 px-5 py-2 text-xs text-ink-700">
          Jumlah titik ({stops.length}) berbeda dari dasar perhitungan biaya ({drops} drop). Fee multidrop belum disesuaikan otomatis.
        </div>
      )}

      {stops.length === 0 ? (
        <div className="p-5 text-sm text-mist-500">
          Belum ada titik. Trip dengan satu tujuan boleh tanpa titik; driver tetap bisa mengunggah foto POD di level trip.
        </div>
      ) : (
        <ul className="divide-y divide-mist-200">
          {stops.map((s, i) => {
            const st = STOP_STATUS[s.status] ?? STOP_STATUS.pending;
            const maps = mapsLink(s.address || s.name);
            const tel = telLink(s.contact_phone);
            return (
              <li key={s.id} className="flex gap-3 px-5 py-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-brand">{i + 1}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{s.name}</span>
                    <span className={clsx("badge", st.style)}>{st.label}</span>
                  </div>
                  {s.address && (
                    <a href={maps ?? "#"} target="_blank" rel="noreferrer" className="mt-0.5 flex items-start gap-1 text-sm text-mist-500 hover:text-brand">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {s.address}
                    </a>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-mist-500">
                    {s.contact_name && <span>{s.contact_name}</span>}
                    {tel && <a href={tel} className="flex items-center gap-1 hover:text-brand"><Phone className="h-3 w-3" /> {s.contact_phone}</a>}
                    {s.cargo && <span>Muatan: {s.cargo}</span>}
                    {s.weight_kg != null && <span>{num(s.weight_kg)} kg</span>}
                  </div>
                  {(s.arrived_at || s.delivered_at || s.received_by) && (
                    <div className="mt-1 text-xs text-mist-500">
                      {s.arrived_at && <>Tiba {dateTimeID(s.arrived_at)}. </>}
                      {s.delivered_at && <>Selesai {dateTimeID(s.delivered_at)}. </>}
                      {s.received_by && <>Penerima: {s.received_by}.</>}
                    </div>
                  )}
                  {s.notes && <div className="mt-1 text-xs text-mist-500">Catatan: {s.notes}</div>}
                  {canOverride && (
                    <select className="mt-2 rounded border border-mist-300 bg-white px-2 py-1 text-xs" value={s.status} onChange={(e) => setStatus(s, e.target.value)} aria-label="Ubah status titik">
                      {Object.entries(STOP_STATUS).map(([v, o]) => <option key={v} value={v}>{o.label}</option>)}
                    </select>
                  )}
                </div>
                {editable && (
                  <div className="flex shrink-0 flex-col items-center gap-0.5">
                    <button disabled={busy || i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-mist-500 hover:bg-mist-200 disabled:opacity-30" aria-label="Naik"><ArrowUp className="h-4 w-4" /></button>
                    <button disabled={busy || i === stops.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-mist-500 hover:bg-mist-200 disabled:opacity-30" aria-label="Turun"><ArrowDown className="h-4 w-4" /></button>
                    <button onClick={() => openEdit(s)} className="rounded p-1 text-mist-500 hover:bg-mist-200 hover:text-ink" aria-label="Edit"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(s)} className="rounded p-1 text-mist-500 hover:bg-red-50 hover:text-red-600" aria-label="Hapus"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setForm(null)} />
          <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-mist-200 px-5 py-4">
              <h3 className="text-lg font-bold">{editId ? "Edit" : "Tambah"} Titik Drop</h3>
              <button onClick={() => setForm(null)} aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label">Nama Titik / Penerima *</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Alamat</label>
                <textarea className="input min-h-[64px]" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div>
                <label className="label">Nama Kontak</label>
                <input className="input" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} />
              </div>
              <div>
                <label className="label">No. HP Kontak</label>
                <input className="input" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} />
              </div>
              <div>
                <label className="label">Muatan</label>
                <input className="input" value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} />
              </div>
              <div>
                <label className="label">Berat (kg)</label>
                <input className="input" type="number" min={0} step="any" value={form.weight_kg} onChange={(e) => setForm({ ...form, weight_kg: e.target.value })} />
              </div>
            </div>
            {err && <p className="px-5 text-sm text-red-600">{err}</p>}
            <div className="flex justify-end gap-2 border-t border-mist-200 p-4">
              <button className="btn-ghost" onClick={() => setForm(null)}>Batal</button>
              <button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Menyimpan..." : "Simpan"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
