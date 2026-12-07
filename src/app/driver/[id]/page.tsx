"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import clsx from "clsx";
import {
  ArrowLeft, Banknote, Camera, CheckCircle2, Flag, MapPin, Navigation, Phone, Play, Trash2, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchDriverPayload, type DriverStop, type FetchResult } from "@/lib/driver";
import { compressImage } from "@/lib/image";
import { getPosition } from "@/lib/geo";
import { useSignedUrls } from "@/lib/useSignedUrls";
import { dateID, dateTimeID, num, rp } from "@/lib/format";
import { ALLOWANCE_STATUS, PAY_METHOD, STOP_STATUS, TRIP_STATUS_LABEL, TRIP_STATUS_STYLE, mapsLink, telLink } from "@/lib/labels";
import type { Row } from "@/lib/types";

type Sheet = { mode: "deliver" | "fail"; stop: DriverStop } | null;
type Result = { error: { message: string } | null };

export default function DriverTripPage() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [res, setRes] = useState<FetchResult | null>(null);
  const [photos, setPhotos] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [recv, setRecv] = useState("");
  const [note, setNote] = useState("");
  const [sheetErr, setSheetErr] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<{ stopId: string | null; kind: "pod" | "load" }>({ stopId: null, kind: "pod" });

  const load = useCallback(async () => {
    const r = await fetchDriverPayload(supabase);
    setRes(r);
    if (r.payload && !r.offline) {
      const { data } = await supabase
        .from("trip_photos")
        .select("id,stop_id,kind,path,created_at")
        .eq("trip_id", id)
        .order("created_at");
      setPhotos(data ?? []);
    }
  }, [supabase, id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const urls = useSignedUrls(photos.map((p) => p.path));
  const trip = res?.payload?.trips.find((t) => t.id === id) ?? null;
  const requirePod = res?.payload?.require_pod ?? true;
  const disabled = busy !== null || !online;

  async function run(key: string, fn: () => PromiseLike<Result>) {
    setBusy(key);
    setError("");
    try {
      const r = await fn();
      if (r.error) setError(r.error.message);
    } catch (e: any) {
      setError(e?.message ?? "Terjadi kesalahan. Coba lagi.");
    }
    await load();
    setBusy(null);
  }

  function pick(stopId: string | null, kind: "pod" | "load") {
    target.current = { stopId, kind };
    fileRef.current?.click();
  }

  function upload(file: File, stopId: string | null, kind: "pod" | "load") {
    return run("upload", async () => {
      const blob = await compressImage(file);
      const path = `${id}/${stopId ?? "trip"}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const up = await supabase.storage.from("pod").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (up.error) return { error: up.error };
      const pos = await getPosition(3000);
      const ins = await supabase.from("trip_photos").insert({
        trip_id: id, stop_id: stopId, kind, path, lat: pos?.lat ?? null, lng: pos?.lng ?? null,
      });
      if (ins.error) {
        await supabase.storage.from("pod").remove([path]);
        return { error: ins.error };
      }
      return { error: null };
    });
  }

  function removePhoto(p: Row) {
    if (!confirm("Hapus foto ini?")) return;
    return run("del", async () => {
      await supabase.storage.from("pod").remove([p.path]);
      return supabase.from("trip_photos").delete().eq("id", p.id);
    });
  }

  function stopAction(stop: DriverStop, status: "arrived" | "delivered" | "failed", receivedBy?: string, notes?: string) {
    return run("stop" + stop.id, async () => {
      const pos = await getPosition();
      return supabase.rpc("driver_update_stop", {
        p_stop: stop.id, p_status: status, p_received_by: receivedBy ?? null, p_notes: notes ?? null,
        p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null,
      });
    });
  }

  function submitSheet() {
    if (!sheet) return;
    const { mode, stop } = sheet;
    if (mode === "deliver") {
      if (!recv.trim()) return setSheetErr("Nama penerima wajib diisi.");
      if (requirePod && !photos.some((p) => p.stop_id === stop.id && p.kind === "pod")) {
        return setSheetErr("Ambil foto POD dulu sebelum menandai terkirim.");
      }
    } else if (!note.trim()) {
      return setSheetErr("Alasan gagal kirim wajib diisi.");
    }
    setSheet(null);
    stopAction(stop, mode === "deliver" ? "delivered" : "failed", mode === "deliver" ? recv.trim() : undefined, note.trim() || undefined);
  }

  function openSheet(mode: "deliver" | "fail", stop: DriverStop) {
    setRecv("");
    setNote("");
    setSheetErr("");
    setSheet({ mode, stop });
  }

  if (!res) return <div className="py-10 text-center text-sm text-mist-500">Memuat...</div>;
  if (!trip) {
    return (
      <div className="card p-5 text-sm">
        <Link href="/driver" className="mb-3 inline-flex items-center gap-1 font-semibold text-brand"><ArrowLeft className="h-4 w-4" /> Kembali</Link>
        <p className="text-mist-500">Tugas tidak ditemukan atau sudah tidak aktif.</p>
      </div>
    );
  }

  const stops = trip.stops;
  const allFinal = stops.length > 0 && stops.every((s) => s.status === "delivered" || s.status === "failed");
  const tripPod = photos.filter((p) => !p.stop_id && p.kind === "pod");
  const loadPhotos = photos.filter((p) => p.kind === "load");
  const canFinish =
    trip.status === "on_the_way" && (stops.length > 0 ? allFinal : !requirePod || tripPod.length > 0);
  const al = trip.allowance;
  const alSt = al ? ALLOWANCE_STATUS[al.status] : null;

  return (
    <div className="space-y-4">
      <Link href="/driver" className="inline-flex items-center gap-1 text-sm font-semibold text-mist-500"><ArrowLeft className="h-4 w-4" /> Semua tugas</Link>

      {res.offline && (
        <div className="rounded-lg bg-yellow-100 p-3 text-xs font-semibold text-yellow-800">
          Menampilkan data offline{res.cachedAt ? ` (terakhir ${dateTimeID(res.cachedAt)})` : ""}. Aksi dinonaktifkan sampai ada sinyal.
        </div>
      )}
      {error && <div className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{error}</div>}

      <div className="card p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-lg font-bold">{trip.trip_no}</div>
            <div className="text-xs text-mist-500">{dateID(trip.trip_date)}</div>
          </div>
          <span className={clsx("badge", TRIP_STATUS_STYLE[trip.status])}>{TRIP_STATUS_LABEL[trip.status]}</span>
        </div>
        <div className="mt-2 font-semibold">{trip.route_name ?? "-"}{trip.round_trip ? " (PP)" : ""}</div>
        <div className="text-sm text-mist-500">{trip.origin} → {trip.destination}</div>
        <div className="mt-1 text-sm text-mist-500">{trip.customer ?? "Tanpa customer"} - {trip.fleet}{trip.plate ? ` - ${trip.plate}` : ""}</div>
        {trip.notes && <p className="mt-3 rounded-lg bg-brand-50 p-2 text-xs text-ink-700">Catatan kantor: {trip.notes}</p>}
      </div>

      {/* UANG JALAN */}
      <div className="card p-4">
        <div className="mb-1 flex items-center gap-2 text-sm font-bold"><Banknote className="h-4 w-4 text-brand" /> Uang Jalan</div>
        {al && alSt ? (
          <>
            <div className="flex items-center justify-between">
              <div className="text-2xl font-bold">{rp(al.amount)}</div>
              <span className={clsx("badge", alSt.style)}>{alSt.label}</span>
            </div>
            <div className="text-xs text-mist-500">{PAY_METHOD[al.method]}{al.paid_at ? `, dicairkan ${dateTimeID(al.paid_at)}` : ""}</div>
            {al.status === "paid" && !al.received_at && (
              <button
                className="btn-primary mt-3 w-full py-3 text-base"
                disabled={disabled}
                onClick={() => run("allow", () => supabase.rpc("driver_confirm_allowance", { p_allowance: al.id }))}
              >
                <CheckCircle2 className="h-5 w-5" /> Saya sudah menerima uang jalan
              </button>
            )}
            {al.received_at && <div className="mt-2 text-xs font-semibold text-green-700">Diterima {dateTimeID(al.received_at)}</div>}
            {(al.status === "requested" || al.status === "approved") && (
              <p className="mt-2 text-xs text-mist-500">Menunggu pencairan dari kantor.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-mist-500">Uang jalan belum diajukan kantor.</p>
        )}
      </div>

      {/* MULAI */}
      {trip.status === "assigned" && (
        <div className="card space-y-3 p-4">
          <div className="text-sm font-bold">Sebelum berangkat</div>
          <button className="btn-ghost w-full py-3" disabled={disabled} onClick={() => pick(null, "load")}>
            <Camera className="h-5 w-5" /> Foto muatan di unit (opsional, {loadPhotos.length})
          </button>
          <Thumbs photos={loadPhotos} urls={urls} onDelete={removePhoto} disabled={disabled} />
          {(!al || al.status !== "paid") && (
            <p className="rounded-lg bg-yellow-50 p-2 text-xs text-yellow-800">Uang jalan belum dicairkan. Hubungi Operational bila perlu.</p>
          )}
          <button className="btn-primary w-full py-3.5 text-base" disabled={disabled} onClick={() => run("start", () => supabase.rpc("driver_start_trip", { p_trip: id }))}>
            <Play className="h-5 w-5" /> {busy === "start" ? "Memulai..." : "Mulai Perjalanan"}
          </button>
        </div>
      )}

      {/* TITIK DROP */}
      {stops.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-mist-500">Titik Pengiriman ({stops.length})</h2>
          {stops.map((s, i) => {
            const st = STOP_STATUS[s.status];
            const sp = photos.filter((p) => p.stop_id === s.id);
            const podCount = sp.filter((p) => p.kind === "pod").length;
            const maps = mapsLink(s.address || s.name);
            const tel = telLink(s.contact_phone);
            const running = trip.status === "on_the_way";
            return (
              <div key={s.id} className={clsx("card p-4", s.status === "delivered" && "border-green-200", s.status === "failed" && "border-red-200")}>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-brand">{i + 1}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{s.name}</span>
                      <span className={clsx("badge", st.style)}>{st.label}</span>
                    </div>
                    {s.address && <div className="mt-0.5 flex gap-1 text-sm text-mist-500"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {s.address}</div>}
                    {(s.cargo || s.weight_kg != null) && (
                      <div className="mt-1 text-xs text-mist-500">{s.cargo}{s.cargo && s.weight_kg != null ? " - " : ""}{s.weight_kg != null ? `${num(s.weight_kg)} kg` : ""}</div>
                    )}
                    {s.contact_name && <div className="mt-1 text-xs text-mist-500">Kontak: {s.contact_name}</div>}
                    {s.received_by && <div className="mt-1 text-xs font-semibold text-green-700">Diterima oleh {s.received_by}</div>}
                    {s.status === "failed" && s.notes && <div className="mt-1 text-xs font-semibold text-red-600">Gagal: {s.notes}</div>}
                  </div>
                </div>

                <div className="mt-3 flex gap-2">
                  {maps && (
                    <a href={maps} target="_blank" rel="noreferrer" className="btn-ghost flex-1 !py-2.5"><Navigation className="h-4 w-4" /> Navigasi</a>
                  )}
                  {tel && (
                    <a href={tel} className="btn-ghost flex-1 !py-2.5"><Phone className="h-4 w-4" /> Telepon</a>
                  )}
                </div>

                {running && s.status === "pending" && (
                  <button className="btn-dark mt-2 w-full py-3" disabled={disabled} onClick={() => stopAction(s, "arrived")}>
                    {busy === "stop" + s.id ? "Memproses..." : "Tiba di Lokasi"}
                  </button>
                )}
                {running && s.status === "arrived" && (
                  <div className="mt-2 space-y-2">
                    <button className="btn-ghost w-full py-3" disabled={disabled} onClick={() => pick(s.id, "pod")}>
                      <Camera className="h-5 w-5" /> {busy === "upload" ? "Mengunggah..." : `Ambil Foto POD (${podCount})`}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button className="btn-primary py-3" disabled={disabled} onClick={() => openSheet("deliver", s)}>Selesai Kirim</button>
                      <button className="btn-danger py-3" disabled={disabled} onClick={() => openSheet("fail", s)}>Gagal Kirim</button>
                    </div>
                  </div>
                )}
                {sp.length > 0 && <div className="mt-3"><Thumbs photos={sp} urls={urls} onDelete={removePhoto} disabled={disabled || trip.status === "delivered"} /></div>}
              </div>
            );
          })}
        </div>
      )}

      {/* POD LEVEL TRIP (tanpa titik) */}
      {stops.length === 0 && trip.status === "on_the_way" && (
        <div className="card space-y-3 p-4">
          <div className="text-sm font-bold">Bukti Pengiriman</div>
          <p className="text-xs text-mist-500">Trip ini tidak punya daftar titik. Ambil foto POD / surat jalan bertanda tangan penerima.</p>
          <button className="btn-ghost w-full py-3" disabled={disabled} onClick={() => pick(null, "pod")}>
            <Camera className="h-5 w-5" /> {busy === "upload" ? "Mengunggah..." : `Ambil Foto POD (${tripPod.length})`}
          </button>
          <Thumbs photos={tripPod} urls={urls} onDelete={removePhoto} disabled={disabled} />
        </div>
      )}

      {trip.status === "on_the_way" && (
        <button
          className="btn-primary w-full py-4 text-base"
          disabled={disabled || !canFinish}
          onClick={() => confirm("Selesaikan trip ini?") && run("finish", () => supabase.rpc("driver_finish_trip", { p_trip: id }))}
        >
          <Flag className="h-5 w-5" /> {busy === "finish" ? "Menyelesaikan..." : "Selesaikan Trip"}
        </button>
      )}
      {trip.status === "on_the_way" && !canFinish && (
        <p className="text-center text-xs text-mist-500">
          {stops.length > 0 ? "Selesaikan atau tandai gagal semua titik untuk menutup trip." : "Ambil foto POD dulu untuk menutup trip."}
        </p>
      )}
      {trip.status === "delivered" && (
        <div className="card flex items-center gap-3 border-green-200 p-4 text-sm font-semibold text-green-700">
          <CheckCircle2 className="h-6 w-6" /> Trip selesai. Terima kasih!
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f, target.current.stopId, target.current.kind);
        }}
      />

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSheet(null)} />
          <div className="relative w-full max-w-md rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-bold">{sheet.mode === "deliver" ? "Selesai Kirim" : "Gagal Kirim"}</h3>
              <button onClick={() => setSheet(null)} aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>
            <p className="mb-3 text-sm text-mist-500">{sheet.stop.name}</p>
            {sheet.mode === "deliver" ? (
              <div className="space-y-3">
                <div>
                  <label className="label">Nama penerima *</label>
                  <input className="input py-3 text-base" value={recv} onChange={(e) => setRecv(e.target.value)} autoFocus />
                </div>
                <div>
                  <label className="label">Catatan (opsional)</label>
                  <input className="input py-3 text-base" value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
              </div>
            ) : (
              <div>
                <label className="label">Alasan gagal kirim *</label>
                <textarea className="input min-h-[80px] text-base" value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="contoh: toko tutup, penerima menolak" />
              </div>
            )}
            {sheetErr && <p className="mt-2 text-sm text-red-600">{sheetErr}</p>}
            <button className={clsx("mt-4 w-full py-3.5 text-base", sheet.mode === "deliver" ? "btn-primary" : "btn-danger")} onClick={submitSheet}>
              Konfirmasi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Thumbs({ photos, urls, onDelete, disabled }: { photos: Row[]; urls: Record<string, string>; onDelete: (p: Row) => void; disabled: boolean }) {
  if (!photos.length) return null;
  return (
    <div className="grid grid-cols-4 gap-2">
      {photos.map((p) => (
        <div key={p.id} className="relative overflow-hidden rounded-lg border border-mist-200 bg-mist-100">
          {urls[p.path] ? (
            <a href={urls[p.path]} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[p.path]} alt="Foto" className="aspect-square w-full object-cover" />
            </a>
          ) : (
            <div className="aspect-square w-full animate-pulse bg-mist-200" />
          )}
          {!disabled && (
            <button onClick={() => onDelete(p)} className="absolute right-0.5 top-0.5 rounded bg-white/90 p-1 text-red-600" aria-label="Hapus foto">
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
