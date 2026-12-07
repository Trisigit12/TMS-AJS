export const TRIP_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  assigned: "Siap Jalan",
  on_the_way: "Dalam Perjalanan",
  delivered: "Terkirim",
  cancelled: "Dibatalkan",
};

export const TRIP_STATUS_STYLE: Record<string, string> = {
  draft: "bg-mist-200 text-ink-700",
  assigned: "bg-blue-100 text-blue-700",
  on_the_way: "bg-orange-100 text-orange-700",
  delivered: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
};

export const STOP_STATUS: Record<string, { label: string; style: string }> = {
  pending: { label: "Menunggu", style: "bg-mist-200 text-ink-700" },
  arrived: { label: "Tiba", style: "bg-blue-100 text-blue-700" },
  delivered: { label: "Terkirim", style: "bg-green-100 text-green-700" },
  failed: { label: "Gagal", style: "bg-red-100 text-red-700" },
};

export const ALLOWANCE_STATUS: Record<string, { label: string; style: string }> = {
  requested: { label: "Menunggu Persetujuan", style: "bg-yellow-100 text-yellow-800" },
  approved: { label: "Disetujui, belum dicairkan", style: "bg-blue-100 text-blue-700" },
  paid: { label: "Sudah Dicairkan", style: "bg-orange-100 text-orange-700" },
  settled: { label: "Settlement Selesai", style: "bg-green-100 text-green-700" },
  rejected: { label: "Ditolak", style: "bg-red-100 text-red-700" },
};

export const PAY_METHOD: Record<string, string> = { cash: "Tunai", transfer: "Transfer" };

export function mapsLink(q: string | null | undefined): string | null {
  if (!q) return null;
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(q);
}

export function telLink(p: string | null | undefined): string | null {
  if (!p) return null;
  return "tel:" + p.replace(/[^0-9+]/g, "");
}
