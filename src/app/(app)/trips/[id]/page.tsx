"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, MapPin, Trash2, UserCheck } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { useMe } from "@/components/AppShell";
import { rp, pct, dateID, dateTimeID, num } from "@/lib/format";
import { TRIP_STATUS, type Row } from "@/lib/types";
import { TRIP_STATUS_STYLE } from "@/lib/labels";
import StopsEditor from "@/components/trip/StopsEditor";
import AssignDialog from "@/components/trip/AssignDialog";
import AllowancePanel from "@/components/trip/AllowancePanel";
import PodGallery from "@/components/trip/PodGallery";

export default function TripDetailPage() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const me = useMe();
  const isOps = me.role === "owner" || me.role === "operational";

  const [trip, setTrip] = useState<Row | null>(null);
  const [stops, setStops] = useState<Row[]>([]);
  const [events, setEvents] = useState<Row[]>([]);
  const [photos, setPhotos] = useState<Row[]>([]);
  const [activeAllowance, setActiveAllowance] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [assigning, setAssigning] = useState(false);

  const load = useCallback(async () => {
    const [t, s, e, p] = await Promise.all([
      supabase
        .from("trips")
        .select("*, customers(name,ppn,pph23), routes(name,origin,destination,distance_km), fleet_types(name), vehicles(plate), drivers(name,phone)")
        .eq("id", id)
        .maybeSingle(),
      supabase.from("trip_stops").select("*").eq("trip_id", id).order("seq").order("created_at"),
      supabase.from("trip_events").select("*, profiles(full_name)").eq("trip_id", id).order("created_at", { ascending: false }),
      supabase.from("trip_photos").select("*").eq("trip_id", id).order("created_at"),
    ]);
    if (t.error) setError(t.error.message);
    setTrip(t.data ?? null);
    setStops(s.data ?? []);
    setEvents(e.data ?? []);
    setPhotos(p.data ?? []);
    setLoading(false);
  }, [supabase, id]);

  useEffect(() => { load(); }, [load]);

  async function setStatus(status: string) {
    if (!trip) return;
    if (status === "cancelled" && !confirm("Batalkan trip ini? Pastikan uang jalan yang sudah dicairkan ditangani (settlement).")) return;
    if (status === "delivered" && stops.some((s) => s.status === "pending" || s.status === "arrived")) {
      if (!confirm("Masih ada titik yang belum selesai. Tetap tandai trip Terkirim?")) return;
    }
    const { error } = await supabase.from("trips").update({ status }).eq("id", trip.id);
    if (error) alert(error.message);
    else load();
  }

  async function removeTrip() {
    if (!trip || !confirm(`Hapus trip ${trip.trip_no} beserta titik dan foto? Tindakan ini tidak bisa dibatalkan.`)) return;
    const paths = photos.map((p) => p.path as string);
    const { error } = await supabase.from("trips").delete().eq("id", trip.id);
    if (error) {
      alert(
        error.message.includes("foreign key") || error.message.includes("violates")
          ? "Trip ini punya data uang jalan sehingga tidak bisa dihapus. Ubah statusnya menjadi Dibatalkan."
          : error.message
      );
      return;
    }
    if (paths.length) await supabase.storage.from("pod").remove(paths);
    router.replace("/trips");
  }

  async function deletePhoto(p: Row) {
    if (!confirm("Hapus foto ini?")) return;
    await supabase.storage.from("pod").remove([p.path]);
    const { error } = await supabase.from("trip_photos").delete().eq("id", p.id);
    if (error) alert(error.message);
    else load();
  }

  if (loading) return <div className="text-sm text-mist-500">Memuat...</div>;
  if (!trip) {
    return (
      <div className="card p-6 text-sm">
        {error ? `Gagal memuat: ${error}` : "Trip tidak ditemukan."}{" "}
        <Link href="/trips" className="font-semibold text-brand">Kembali ke daftar</Link>
      </div>
    );
  }

  const c = trip.calc as Row | null;
  const canAssign = isOps && (trip.status === "draft" || trip.status === "assigned");
  const allowanceLocked = !!activeAllowance;

  return (
    <div>
      <Link href="/trips" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-mist-500 hover:text-brand">
        <ArrowLeft className="h-4 w-4" /> Daftar Trip
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1>{trip.trip_no}</h1>
            <span className={clsx("badge", TRIP_STATUS_STYLE[trip.status])}>{TRIP_STATUS.find((s) => s.value === trip.status)?.label}</span>
          </div>
          <p className="mt-1 text-sm text-mist-500">
            {trip.customers?.name ?? "Tanpa customer"} - {trip.routes?.name} - {dateID(trip.trip_date)}
          </p>
        </div>
        {isOps && (
          <select
            className="input !w-auto"
            value={trip.status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Ubah status trip"
          >
            {TRIP_STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="card grid gap-4 p-5 sm:grid-cols-3">
            <Info k="Rute" v={`${trip.routes?.origin ?? "-"} → ${trip.routes?.destination ?? "-"}`} />
            <Info k="Tipe perjalanan" v={trip.round_trip ? "Pulang-pergi" : "Sekali jalan"} />
            <Info k="Jarak total" v={c ? `${num(c.totalKm)} km, ${trip.days} hari` : `${trip.days} hari`} />
            <Info k="Armada" v={trip.fleet_types?.name ?? "-"} />
            <Info k="Unit" v={trip.vehicles?.plate ?? "Belum ditentukan"} warn={!trip.vehicles?.plate} />
            <Info k="Driver" v={trip.drivers?.name ?? "Belum ditentukan"} warn={!trip.drivers?.name} />
          </div>

          <StopsEditor tripId={trip.id} tripStatus={trip.status} stops={stops} role={me.role} drops={trip.drops} onChanged={load} />

          <PodGallery photos={photos} stops={stops} canDelete={isOps} onDelete={deletePhoto} />

          <div className="card overflow-hidden">
            <div className="border-b border-mist-200 px-5 py-3"><h2 className="font-bold">Jejak Aktivitas</h2></div>
            {events.length === 0 ? (
              <div className="p-5 text-sm text-mist-500">Belum ada aktivitas.</div>
            ) : (
              <ol className="space-y-4 p-5">
                {events.map((ev) => (
                  <li key={ev.id} className="flex gap-3">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" />
                    <div className="min-w-0 flex-1 text-sm">
                      <div>{ev.message}</div>
                      <div className="text-xs text-mist-500">
                        {dateTimeID(ev.created_at)}
                        {ev.profiles?.full_name ? ` - ${ev.profiles.full_name}` : ""}
                        {ev.lat != null && ev.lng != null && (
                          <a
                            className="ml-2 inline-flex items-center gap-0.5 text-brand hover:underline"
                            href={`https://www.google.com/maps?q=${ev.lat},${ev.lng}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <MapPin className="h-3 w-3" /> lokasi
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-mist-200 px-5 py-3">
              <h2 className="font-bold">Penugasan</h2>
              {canAssign && (
                <button className="btn-ghost !px-3 !py-1.5" onClick={() => setAssigning(true)}>
                  <UserCheck className="h-4 w-4" /> {trip.vehicle_id || trip.driver_id ? "Ubah" : "Tugaskan"}
                </button>
              )}
            </div>
            <div className="space-y-2 p-5 text-sm">
              <div className="flex justify-between"><span className="text-mist-500">Unit</span><span className="font-semibold">{trip.vehicles?.plate ?? "-"}</span></div>
              <div className="flex justify-between"><span className="text-mist-500">Driver</span><span className="font-semibold">{trip.drivers?.name ?? "-"}</span></div>
              {trip.dispatched_at && <div className="flex justify-between"><span className="text-mist-500">Di-dispatch</span><span>{dateTimeID(trip.dispatched_at)}</span></div>}
              {trip.started_at && <div className="flex justify-between"><span className="text-mist-500">Berangkat</span><span>{dateTimeID(trip.started_at)}</span></div>}
              {trip.completed_at && <div className="flex justify-between"><span className="text-mist-500">Selesai</span><span>{dateTimeID(trip.completed_at)}</span></div>}
            </div>
          </div>

          {isOps && <AllowancePanel trip={trip} role={me.role} onChanged={load} onLoaded={setActiveAllowance} />}

          <div className="card overflow-hidden">
            <div className="border-b border-mist-200 px-5 py-3"><h2 className="font-bold">Biaya & Margin</h2></div>
            <div className="space-y-1 p-5 text-sm">
              <R k="BBM" v={trip.fuel_cost} />
              <R k="Tol" v={trip.toll_cost} />
              <R k="Total uang jalan" v={trip.uang_jalan} bold />
              <R k="Sewa unit" v={trip.rental_cost} />
              <R k="Gaji driver (alokasi)" v={trip.driver_cost} />
              <R k="Perawatan" v={trip.maintenance_cost} />
              <R k="Overhead" v={trip.overhead_cost} />
              <R k="Biaya lain" v={trip.other_cost} />
              <R k="Total biaya" v={trip.total_cost} bold />
              <R k="Harga jual" v={trip.selling_price} />
              <div className={clsx("mt-2 flex justify-between rounded-lg px-3 py-2 font-bold", Number(trip.margin) < 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700")}>
                <span>Margin</span><span>{rp(trip.margin)} ({pct(trip.margin_pct)})</span>
              </div>
              <R k="PPN" v={trip.ppn_amount} />
              <R k="PPh 23 (dipotong customer)" v={trip.pph23_amount} />
              <p className="pt-2 text-xs text-mist-500">Angka adalah snapshot saat trip dibuat.</p>
            </div>
          </div>

          {trip.notes && <div className="card p-5 text-sm text-mist-500">Catatan: {trip.notes}</div>}

          {me.role === "owner" && (
            <button className="btn-danger w-full" onClick={removeTrip}><Trash2 className="h-4 w-4" /> Hapus Trip</button>
          )}
        </div>
      </div>

      {assigning && (
        <AssignDialog
          trip={trip}
          driverLocked={allowanceLocked}
          onClose={() => setAssigning(false)}
          onSaved={() => { setAssigning(false); load(); }}
        />
      )}
    </div>
  );
}

function Info({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <div>
      <div className="label">{k}</div>
      <div className={clsx("text-sm font-medium", warn && "text-red-600")}>{v}</div>
    </div>
  );
}

function R({ k, v, bold }: { k: string; v: number; bold?: boolean }) {
  return (
    <div className={clsx("flex justify-between gap-3", bold && "border-t border-mist-200 pt-1 font-bold")}>
      <span>{k}</span><span className="whitespace-nowrap">{rp(v)}</span>
    </div>
  );
}
