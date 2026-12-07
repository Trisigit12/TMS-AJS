import type { SupabaseClient } from "@supabase/supabase-js";

export type DriverStop = {
  id: string;
  trip_id: string;
  seq: number;
  name: string;
  address: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  cargo: string | null;
  weight_kg: number | null;
  status: "pending" | "arrived" | "delivered" | "failed";
  arrived_at: string | null;
  delivered_at: string | null;
  received_by: string | null;
  notes: string | null;
};

export type DriverAllowance = {
  id: string;
  amount: number;
  method: "cash" | "transfer";
  status: string;
  paid_at: string | null;
  received_at: string | null;
};

export type DriverTrip = {
  id: string;
  trip_no: string;
  trip_date: string;
  status: "assigned" | "on_the_way" | "delivered";
  customer: string | null;
  route_name: string | null;
  origin: string | null;
  destination: string | null;
  plate: string | null;
  fleet: string | null;
  round_trip: boolean;
  notes: string | null;
  stops: DriverStop[];
  allowance: DriverAllowance | null;
};

export type DriverPayload = { require_pod: boolean; trips: DriverTrip[] };

export const DRIVER_CACHE_KEY = "ajs.driver.payload";

export function readCache(): { payload: DriverPayload; at: string } | null {
  try {
    const raw = localStorage.getItem(DRIVER_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(payload: DriverPayload) {
  try {
    localStorage.setItem(DRIVER_CACHE_KEY, JSON.stringify({ payload, at: new Date().toISOString() }));
  } catch {
    /* penyimpanan penuh / diblokir: abaikan */
  }
}

export function clearCache() {
  try {
    localStorage.removeItem(DRIVER_CACHE_KEY);
  } catch {
    /* abaikan */
  }
}

export type FetchResult = {
  payload: DriverPayload | null;
  linked: boolean; // false = akun belum ditautkan ke data Driver
  offline: boolean; // true = data berasal dari cache terakhir
  cachedAt?: string;
  error?: string;
};

export async function fetchDriverPayload(supabase: SupabaseClient): Promise<FetchResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const c = readCache();
    if (c) return { payload: c.payload, linked: true, offline: true, cachedAt: c.at };
  }
  const { data, error } = await supabase.rpc("driver_my_trips");
  if (error) {
    const c = readCache();
    if (c) return { payload: c.payload, linked: true, offline: true, cachedAt: c.at, error: error.message };
    return { payload: null, linked: true, offline: false, error: error.message };
  }
  if (data === null) return { payload: null, linked: false, offline: false };
  writeCache(data as DriverPayload);
  return { payload: data as DriverPayload, linked: true, offline: false };
}
