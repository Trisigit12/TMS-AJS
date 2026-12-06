"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, num, dateID } from "@/lib/format";
import type { Col, MasterCfg } from "@/lib/master-config";
import type { Row } from "@/lib/types";

function emptyForm(cols: Col[]): Row {
  const f: Row = {};
  for (const c of cols) {
    if (c.default !== undefined) f[c.key] = c.type === "select" ? String(c.default) : c.default;
    else if (c.type === "bool") f[c.key] = false;
    else if (c.type === "multiref") f[c.key] = [];
    else f[c.key] = "";
  }
  return f;
}

export default function MasterTable({ cfg }: { cfg: MasterCfg }) {
  const supabase = useMemo(() => createClient(), []);
  const me = useMe();
  const canWrite = cfg.write.includes(me.role);
  const canRemove = cfg.remove.includes(me.role);
  const canCreate = canWrite && cfg.canCreate !== false;
  const allowed = cfg.read.includes(me.role);

  const [rows, setRows] = useState<Row[]>([]);
  const [refs, setRefs] = useState<Record<string, Row[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Row | null>(null); // null = tutup
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<Row>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error } = await supabase.from(cfg.table).select("*").order(cfg.order, { ascending: true });
    if (error) setError(error.message);
    else setRows(data ?? []);

    const need = Array.from(new Set(cfg.cols.filter((c) => c.ref).map((c) => c.ref!.table)));
    const out: Record<string, Row[]> = {};
    await Promise.all(
      need.map(async (t) => {
        const { data } = await supabase.from(t).select("*");
        out[t] = data ?? [];
      })
    );
    setRefs(out);
    setLoading(false);
  }, [supabase, cfg]);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  const refLabel = (c: Col, id: string | null) => {
    if (!id) return "-";
    const r = refs[c.ref!.table]?.find((x) => x.id === id);
    return r ? r[c.ref!.label] : "-";
  };

  function renderCell(c: Col, r: Row) {
    const v = r[c.key];
    switch (c.type) {
      case "money": return rp(v);
      case "number": return v === null || v === undefined ? "-" : num(v) + (c.suffix ? " " + c.suffix : "");
      case "bool": return (
        <span className={"badge " + (v ? "bg-green-100 text-green-700" : "bg-mist-200 text-mist-500")}>{v ? "Ya" : "Tidak"}</span>
      );
      case "date": return dateID(v);
      case "ref": return refLabel(c, v);
      case "multiref": return `${(v ?? []).length} ruas`;
      case "select": return c.options?.find((o) => o.value === String(v))?.label ?? v ?? "-";
      default: return v || "-";
    }
  }

  const shown = rows.filter((r) => {
    if (!q.trim()) return true;
    const s = q.toLowerCase();
    return cfg.cols.some((c) => {
      if (c.type === "ref") return String(refLabel(c, r[c.key])).toLowerCase().includes(s);
      return String(r[c.key] ?? "").toLowerCase().includes(s);
    });
  });

  function openNew() {
    setIsNew(true);
    setForm(emptyForm(cfg.cols));
    setFormError("");
    setEditing({});
  }
  function openEdit(r: Row) {
    setIsNew(false);
    const f: Row = {};
    for (const c of cfg.cols) {
      const v = r[c.key];
      f[c.key] = c.type === "select" ? String(v ?? "") : c.type === "multiref" ? v ?? [] : v ?? (c.type === "bool" ? false : "");
    }
    setForm(f);
    setFormError("");
    setEditing(r);
  }

  async function save() {
    for (const c of cfg.cols) {
      if (c.required && !c.readOnly && (form[c.key] === "" || form[c.key] === null || form[c.key] === undefined)) {
        setFormError(`"${c.label}" wajib diisi.`);
        return;
      }
    }
    const payload: Row = {};
    for (const c of cfg.cols) {
      if (c.readOnly && !isNew) continue;
      if (c.readOnly && isNew) continue;
      let v = form[c.key];
      if (c.type === "number" || c.type === "money") v = v === "" || v === null ? null : Number(v);
      else if (c.type === "select" && c.key === "toll_class") v = Number(v);
      else if (c.type === "ref" || c.type === "date") v = v === "" ? null : v;
      else if (c.type === "text" || c.type === "textarea") v = v === "" ? null : v;
      payload[c.key] = v;
    }
    // kolom NOT NULL dengan default: jangan kirim null
    for (const c of cfg.cols) {
      if ((c.type === "money") && payload[c.key] === null && c.default !== undefined) payload[c.key] = c.default;
    }

    setSaving(true);
    setFormError("");
    const res = isNew
      ? await supabase.from(cfg.table).insert(payload)
      : await supabase.from(cfg.table).update(payload).eq("id", editing!.id);
    setSaving(false);
    if (res.error) {
      setFormError(res.error.message.includes("duplicate") ? "Data dengan nilai unik yang sama sudah ada." : res.error.message);
      return;
    }
    setEditing(null);
    load();
  }

  async function remove(r: Row) {
    if (!confirm("Hapus data ini? Tindakan tidak bisa dibatalkan.")) return;
    const { error } = await supabase.from(cfg.table).delete().eq("id", r.id);
    if (error) {
      alert(error.message.includes("foreign key") ? "Data ini sedang dipakai di data lain, tidak bisa dihapus." : error.message);
      return;
    }
    load();
  }

  if (!allowed) {
    return <div className="card p-6 text-sm text-mist-500">Anda tidak punya akses ke halaman ini.</div>;
  }

  const visCols = cfg.cols.filter((c) => !c.hideInTable);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>{cfg.title}</h1>
          <p className="mt-1 text-sm text-mist-500">{cfg.subtitle}</p>
        </div>
        {canCreate && (
          <button className="btn-primary" onClick={openNew}><Plus className="h-4 w-4" /> Tambah</button>
        )}
      </div>

      {cfg.note && (
        <div className="mb-4 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-ink-700">{cfg.note}</div>
      )}

      <div className="card overflow-hidden">
        <div className="border-b border-mist-200 p-3">
          <div className="relative max-w-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-mist-500" />
            <input className="input pl-9" placeholder="Cari..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {error && <div className="p-4 text-sm text-red-600">Gagal memuat data: {error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                {visCols.map((c) => <th key={c.key} className="th whitespace-nowrap">{c.label}</th>)}
                {(canWrite || canRemove) && <th className="th w-24" />}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td className="td text-mist-500" colSpan={visCols.length + 1}>Memuat...</td></tr>}
              {!loading && shown.length === 0 && (
                <tr><td className="td text-mist-500" colSpan={visCols.length + 1}>Belum ada data.</td></tr>
              )}
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-mist-100/60">
                  {visCols.map((c) => <td key={c.key} className="td whitespace-nowrap">{renderCell(c, r)}</td>)}
                  {(canWrite || canRemove) && (
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        {canWrite && (
                          <button className="rounded p-1.5 text-mist-500 hover:bg-mist-200 hover:text-ink" onClick={() => openEdit(r)} aria-label="Edit">
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {canRemove && (
                          <button className="rounded p-1.5 text-mist-500 hover:bg-red-50 hover:text-red-600" onClick={() => remove(r)} aria-label="Hapus">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditing(null)} />
          <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-mist-200 bg-white px-5 py-4">
              <h2 className="text-lg font-bold">{isNew ? "Tambah" : "Edit"} {cfg.title}</h2>
              <button onClick={() => setEditing(null)} aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {cfg.cols.map((c) => (
                <div key={c.key} className={c.type === "textarea" || c.type === "multiref" ? "sm:col-span-2" : ""}>
                  <label className="label">{c.label}{c.required && !c.readOnly ? " *" : ""}{c.suffix ? ` (${c.suffix})` : ""}</label>
                  <Field c={c} value={form[c.key]} refs={refs} disabled={!!c.readOnly} onChange={(v) => setForm({ ...form, [c.key]: v })} />
                </div>
              ))}
            </div>
            {formError && <p className="px-5 text-sm text-red-600">{formError}</p>}
            <div className="flex justify-end gap-2 border-t border-mist-200 p-4">
              <button className="btn-ghost" onClick={() => setEditing(null)}>Batal</button>
              <button className="btn-primary" onClick={save} disabled={saving}>{saving ? "Menyimpan..." : "Simpan"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ c, value, refs, disabled, onChange }: {
  c: Col; value: any; refs: Record<string, Row[]>; disabled: boolean; onChange: (v: any) => void;
}) {
  if (c.type === "bool") {
    return (
      <label className="flex h-10 items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-orange-500" checked={!!value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        {value ? "Ya" : "Tidak"}
      </label>
    );
  }
  if (c.type === "textarea") {
    return <textarea className="input min-h-[72px]" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
  }
  if (c.type === "select") {
    return (
      <select className="input" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">- pilih -</option>
        {c.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  if (c.type === "ref") {
    const list = refs[c.ref!.table] ?? [];
    return (
      <select className="input" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">- pilih -</option>
        {list.map((r) => <option key={r.id} value={r.id}>{r[c.ref!.label]}</option>)}
      </select>
    );
  }
  if (c.type === "multiref") {
    const list = refs[c.ref!.table] ?? [];
    const sel: string[] = value ?? [];
    return (
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-mist-300 p-2">
        {list.length === 0 && <div className="text-sm text-mist-500">Belum ada data.</div>}
        {list.map((r) => (
          <label key={r.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox" className="h-4 w-4 accent-orange-500" checked={sel.includes(r.id)}
              onChange={(e) => onChange(e.target.checked ? [...sel, r.id] : sel.filter((x) => x !== r.id))}
            />
            {r[c.ref!.label]}
          </label>
        ))}
      </div>
    );
  }
  if (c.type === "number" || c.type === "money") {
    return <input className="input" type="number" step="any" min={0} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
  }
  if (c.type === "date") {
    return <input className="input" type="date" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
  }
  return <input className="input" type="text" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
}
