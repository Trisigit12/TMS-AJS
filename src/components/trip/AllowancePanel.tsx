"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { rp, dateTimeID } from "@/lib/format";
import { ALLOWANCE_STATUS, PAY_METHOD } from "@/lib/labels";
import type { Role, Row } from "@/lib/types";
import AllowanceActions from "./AllowanceActions";

export function allowanceBalance(a: Row): number {
  return Number(a.amount) - (Number(a.actual_fuel ?? 0) + Number(a.actual_toll ?? 0) + Number(a.actual_other ?? 0));
}

export default function AllowancePanel({
  trip, role, onChanged, onLoaded,
}: { trip: Row; role: Role; onChanged: () => void; onLoaded?: (active: Row | null) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [list, setList] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState<string>(String(trip.uang_jalan ?? ""));
  const [method, setMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.from("allowances").select("*").eq("trip_id", trip.id).order("created_at", { ascending: false });
    setList(data ?? []);
    setLoading(false);
    onLoaded?.((data ?? []).find((x) => x.status !== "rejected") ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, trip.id]);

  useEffect(() => { load(); }, [load]);

  const active = list.find((x) => x.status !== "rejected");
  const lastRejected = !active ? list.find((x) => x.status === "rejected") : undefined;
  const canRequest = !active && trip.driver_id && trip.status !== "cancelled";

  async function request() {
    setBusy(true);
    setErr("");
    const { error } = await supabase.rpc("allowance_request", {
      p_trip: trip.id, p_amount: Number(amount), p_method: method, p_notes: notes || null,
    });
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    setNotes("");
    await load();
    onChanged();
  }

  function changed() {
    load();
    onChanged();
  }

  const st = active ? ALLOWANCE_STATUS[active.status] : null;
  const settled = active?.status === "settled";
  const bal = active ? allowanceBalance(active) : 0;
  const estOther = Number(trip.uang_jalan) - Number(trip.fuel_cost) - Number(trip.toll_cost);

  return (
    <div className="card overflow-hidden">
      <div className="border-b border-mist-200 px-5 py-3">
        <h2 className="font-bold">Uang Jalan</h2>
        <p className="text-xs text-mist-500">Ajukan, setujui, cairkan, lalu settlement setelah trip selesai.</p>
      </div>
      <div className="space-y-3 p-5 text-sm">
        {loading && <div className="text-mist-500">Memuat...</div>}

        {!loading && active && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-2xl font-bold">{rp(active.amount)}</div>
              {st && <span className={clsx("badge", st.style)}>{st.label}</span>}
            </div>
            <div className="text-xs text-mist-500">
              {PAY_METHOD[active.method]}. Estimasi sistem {rp(trip.uang_jalan)}.
            </div>
            <ul className="space-y-0.5 text-xs text-mist-500">
              <li>Diajukan {dateTimeID(active.requested_at)}</li>
              {active.approved_at && <li>Disetujui {dateTimeID(active.approved_at)}</li>}
              {active.paid_at && <li>Dicairkan {dateTimeID(active.paid_at)}{active.payment_ref ? ` (${active.payment_ref})` : ""}</li>}
              {active.received_at && <li>Driver konfirmasi menerima {dateTimeID(active.received_at)}</li>}
              {active.settled_at && <li>Settlement {dateTimeID(active.settled_at)}</li>}
            </ul>
            {active.notes && <p className="rounded-lg bg-mist-100 p-2 text-xs text-mist-500">Catatan: {active.notes}</p>}

            <AllowanceActions a={active} role={role} onChanged={changed} />

            {settled && (
              <div className="rounded-lg border border-mist-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr>
                      <th className="th">Komponen</th>
                      <th className="th text-right">Estimasi</th>
                      <th className="th text-right">Aktual</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td className="td">BBM</td><td className="td text-right">{rp(trip.fuel_cost)}</td><td className="td text-right">{rp(active.actual_fuel)}</td></tr>
                    <tr><td className="td">Tol</td><td className="td text-right">{rp(trip.toll_cost)}</td><td className="td text-right">{rp(active.actual_toll)}</td></tr>
                    <tr><td className="td">Makan, inap, lain-lain</td><td className="td text-right">{rp(estOther)}</td><td className="td text-right">{rp(active.actual_other)}</td></tr>
                    <tr className="font-bold"><td className="td">Total</td><td className="td text-right">{rp(trip.uang_jalan)}</td><td className="td text-right">{rp(Number(active.amount) - bal)}</td></tr>
                  </tbody>
                </table>
                <div className={clsx("px-3 py-2 text-xs font-semibold", bal >= 0 ? "text-green-700" : "text-red-600")}>
                  {bal >= 0
                    ? `Sisa uang jalan ${rp(bal)} dikembalikan driver ke perusahaan.`
                    : `Kurang ${rp(-bal)}: dibayarkan perusahaan ke driver.`}
                </div>
                {active.settle_notes && <p className="px-3 pb-2 text-xs text-mist-500">Catatan: {active.settle_notes}</p>}
              </div>
            )}
          </>
        )}

        {!loading && lastRejected && (
          <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
            Pengajuan sebelumnya ditolak: {lastRejected.reject_reason}. Anda bisa mengajukan ulang.
          </div>
        )}

        {!loading && !active && !trip.driver_id && (
          <p className="text-mist-500">Tentukan driver lewat Penugasan dulu sebelum mengajukan uang jalan.</p>
        )}

        {!loading && canRequest && (role === "owner" || role === "operational") && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Nominal (Rp)</label>
                <input className="input" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div>
                <label className="label">Metode</label>
                <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer</option>
                </select>
              </div>
            </div>
            <input className="input" placeholder="Catatan (opsional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            {err && <p className="text-xs text-red-600">{err}</p>}
            <button className="btn-primary w-full" disabled={busy} onClick={request}>
              {busy ? "Mengajukan..." : "Ajukan Uang Jalan"}
            </button>
            <p className="text-xs text-mist-500">Nominal awal diambil dari estimasi sistem dan boleh diubah.</p>
          </div>
        )}
      </div>
    </div>
  );
}
