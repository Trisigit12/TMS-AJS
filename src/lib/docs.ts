// Label, gaya badge, dan helper untuk proforma & invoice.
export const PF_STATUS: Record<string, { label: string; style: string }> = {
  draft: { label: "Draft", style: "bg-mist-200 text-ink-700" },
  sent: { label: "Menunggu Persetujuan", style: "bg-yellow-100 text-yellow-800" },
  approved: { label: "Disetujui", style: "bg-green-100 text-green-700" },
  rejected: { label: "Ditolak", style: "bg-red-100 text-red-700" },
  cancelled: { label: "Dibatalkan", style: "bg-mist-200 text-mist-500" },
  expired: { label: "Kedaluwarsa", style: "bg-red-100 text-red-700" },
};

export const INV_STATUS: Record<string, { label: string; style: string }> = {
  issued: { label: "Belum Dibayar", style: "bg-yellow-100 text-yellow-800" },
  partial: { label: "Dibayar Sebagian", style: "bg-blue-100 text-blue-700" },
  paid: { label: "Lunas", style: "bg-green-100 text-green-700" },
  void: { label: "Dibatalkan", style: "bg-mist-200 text-mist-500" },
};

export const PAYMENT_METHOD: Record<string, string> = { transfer: "Transfer", cash: "Tunai", other: "Lainnya" };

/** Hari lewat jatuh tempo (positif = terlambat). */
export function daysOverdue(due: string | null | undefined): number {
  if (!due) return 0;
  const d = new Date(due + "T00:00:00");
  const now = new Date();
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((t.getTime() - d.getTime()) / 86400000);
}

export function publicLink(token: string): string {
  const base = typeof window !== "undefined" ? window.location.origin : "";
  return `${base}/p/${token}`;
}

export function whatsappLink(phone: string | null | undefined, text: string): string {
  let p = (phone ?? "").replace(/[^0-9]/g, "");
  if (p.startsWith("0")) p = "62" + p.slice(1);
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export type DocData = {
  kind: "proforma" | "invoice";
  number: string;
  statusLabel?: string;
  issue_date: string;
  second_label: string; // "Berlaku sampai" / "Jatuh tempo"
  second_date: string;
  term_days?: number | null;
  notes?: string | null;
  customer: Record<string, any>;
  company: Record<string, any> | null;
  items: { seq: number; description: string; qty: number; unit_price: number; amount: number }[];
  subtotal: number;
  ppn_pct: number;
  ppn_amount: number;
  pph23_pct: number;
  pph23_amount: number;
  total: number;
};