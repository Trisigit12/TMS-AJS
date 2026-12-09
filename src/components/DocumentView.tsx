"use client";

import Logo from "@/components/Logo";
import { rp, num, dateID } from "@/lib/format";
import type { DocData } from "@/lib/docs";

/** Tampilan dokumen proforma/invoice. Dipakai halaman staf dan halaman publik customer. Siap cetak (Ctrl+P > Simpan PDF). */
export default function DocumentView({ d }: { d: DocData }) {
  const c = d.company ?? {};
  const cu = d.customer ?? {};
  const title = d.kind === "proforma" ? "PROFORMA INVOICE" : "INVOICE";
  return (
    <div className="print-doc mx-auto w-full max-w-3xl overflow-hidden rounded-xl border border-mist-200 bg-white text-ink shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-ink px-5 py-4 text-white print:bg-ink sm:px-6 sm:py-5">
        <Logo className="h-8 sm:h-10" />
        <div className="text-right">
          <div className="text-lg font-bold tracking-wide text-brand">{title}</div>
          <div className="text-sm font-semibold">{d.number}</div>
        </div>
      </div>

      <div className="grid gap-6 p-6 sm:grid-cols-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">Dari</div>
          <div className="mt-1 font-semibold">{c.name ?? "PT Ada Jalan Saudara"}</div>
          {c.address && <div className="whitespace-pre-line text-sm text-ink-700">{c.address}</div>}
          {c.phone && <div className="text-sm text-ink-700">Telp: {c.phone}</div>}
          {c.email && <div className="text-sm text-ink-700">{c.email}</div>}
          {c.npwp && <div className="text-sm text-ink-700">NPWP: {c.npwp}</div>}
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">Kepada</div>
          <div className="mt-1 font-semibold">{cu.name ?? "-"}</div>
          {cu.pic && <div className="text-sm text-ink-700">Up. {cu.pic}</div>}
          {cu.address && <div className="whitespace-pre-line text-sm text-ink-700">{cu.address}</div>}
          {cu.npwp && <div className="text-sm text-ink-700">NPWP: {cu.npwp}</div>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-y border-mist-200 bg-mist-100 px-6 py-3 text-sm sm:grid-cols-4">
        <Meta label="Tanggal terbit" v={dateID(d.issue_date)} />
        <Meta label={d.second_label} v={dateID(d.second_date)} />
        {d.term_days != null && <Meta label="Termin" v={`${d.term_days} hari`} />}
        {d.statusLabel && <Meta label="Status" v={d.statusLabel} />}
      </div>

      <div className="overflow-x-auto px-6 pt-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-ink text-left text-[11px] uppercase tracking-wider text-mist-500">
              <th className="py-2 pr-2">No</th>
              <th className="py-2 pr-2">Deskripsi</th>
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Harga</th>
              <th className="py-2 text-right">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {d.items.map((it) => (
              <tr key={it.seq} className="border-b border-mist-200 align-top">
                <td className="py-2 pr-2 text-mist-500">{it.seq}</td>
                <td className="py-2 pr-2">{it.description}</td>
                <td className="py-2 pr-2 text-right">{num(it.qty)}</td>
                <td className="whitespace-nowrap py-2 pr-2 text-right">{rp(it.unit_price)}</td>
                <td className="whitespace-nowrap py-2 text-right font-medium">{rp(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end px-6 py-4">
        <dl className="w-full max-w-xs space-y-1 text-sm">
          <Row l="Subtotal" v={rp(d.subtotal)} />
          {d.ppn_amount > 0 && <Row l={`PPN ${num(d.ppn_pct)}%`} v={rp(d.ppn_amount)} />}
          <div className="flex justify-between border-t-2 border-ink pt-2 text-base font-bold">
            <dt>Total Tagihan</dt>
            <dd className="text-brand">{rp(d.total)}</dd>
          </div>
          {d.pph23_amount > 0 && (
            <>
              <Row l={`PPh 23 (${num(d.pph23_pct)}%) dipotong customer`} v={"- " + rp(d.pph23_amount)} muted />
              <Row l="Dibayar ke kami" v={rp(d.total - d.pph23_amount)} bold />
            </>
          )}
        </dl>
      </div>

      <div className="grid gap-4 border-t border-mist-200 px-6 py-4 text-sm sm:grid-cols-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">Pembayaran</div>
          {c.bank_name ? (
            <div className="mt-1 text-ink-700">
              {c.bank_name} <b>{c.bank_account}</b>
              <br />a.n. {c.bank_holder}
            </div>
          ) : (
            <div className="mt-1 text-mist-500">Rekening belum diisi.</div>
          )}
          {d.notes && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">Catatan</div>
              <div className="whitespace-pre-line text-ink-700">{d.notes}</div>
            </div>
          )}
        </div>
        <div className="text-center sm:text-right">
          <div className="text-ink-700">Hormat kami,</div>
          <div className="h-16" />
          <div className="font-semibold">{c.signer_name || c.name}</div>
          <div className="text-xs text-mist-500">{c.signer_title}</div>
        </div>
      </div>
      {c.footer_note && <div className="border-t border-mist-200 px-6 py-3 text-center text-xs text-mist-500">{c.footer_note}</div>}
    </div>
  );
}

function Meta({ label, v }: { label: string; v: string }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">{label}</div>
      <div className="font-semibold">{v}</div>
    </div>
  );
}
function Row({ l, v, muted, bold }: { l: string; v: string; muted?: boolean; bold?: boolean }) {
  return (
    <div className={"flex justify-between " + (muted ? "text-mist-500" : "") + (bold ? " font-semibold" : "")}>
      <dt>{l}</dt>
      <dd>{v}</dd>
    </div>
  );
}