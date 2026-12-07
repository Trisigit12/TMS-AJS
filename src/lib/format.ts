const idr = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

export function rp(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  const v = Math.round(Number(n));
  return (v < 0 ? "-Rp " : "Rp ") + idr.format(Math.abs(v));
}

export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return dec.format(Number(n));
}

export function pct(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return dec.format(Number(n)) + "%";
}

export function dateID(d: string | null | undefined): string {
  if (!d) return "-";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return d;
  return x.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export function dateTimeID(d: string | null | undefined): string {
  if (!d) return "-";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return d;
  return x.toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
