"use client";

import { Camera, Trash2 } from "lucide-react";
import { useSignedUrls } from "@/lib/useSignedUrls";
import { dateTimeID } from "@/lib/format";
import type { Row } from "@/lib/types";

const KIND: Record<string, string> = { pod: "POD", load: "Muatan", damage: "Kerusakan", other: "Lainnya" };

export default function PodGallery({
  photos, stops, canDelete, onDelete,
}: { photos: Row[]; stops: Row[]; canDelete: boolean; onDelete: (p: Row) => void }) {
  const urls = useSignedUrls(photos.map((p) => p.path));

  const groups: { title: string; items: Row[] }[] = [];
  stops.forEach((s, i) => {
    const items = photos.filter((p) => p.stop_id === s.id);
    if (items.length) groups.push({ title: `Titik ${i + 1}: ${s.name}`, items });
  });
  const general = photos.filter((p) => !p.stop_id || !stops.some((s) => s.id === p.stop_id));
  if (general.length) groups.push({ title: "Level trip", items: general });

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 border-b border-mist-200 px-5 py-3">
        <Camera className="h-4 w-4 text-brand" />
        <h2 className="font-bold">Foto POD & Bukti</h2>
        <span className="text-xs text-mist-500">({photos.length})</span>
      </div>
      {photos.length === 0 ? (
        <div className="p-5 text-sm text-mist-500">Belum ada foto. Foto diunggah driver dari aplikasi driver.</div>
      ) : (
        <div className="space-y-5 p-5">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-mist-500">{g.title}</div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {g.items.map((p) => (
                  <div key={p.id} className="group relative overflow-hidden rounded-lg border border-mist-200 bg-mist-100">
                    {urls[p.path] ? (
                      <a href={urls[p.path]} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={urls[p.path]} alt="Foto" className="aspect-square w-full object-cover" loading="lazy" />
                      </a>
                    ) : (
                      <div className="aspect-square w-full animate-pulse bg-mist-200" />
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                      {KIND[p.kind] ?? p.kind} - {dateTimeID(p.created_at)}
                    </div>
                    {canDelete && (
                      <button
                        onClick={() => onDelete(p)}
                        className="absolute right-1 top-1 rounded bg-white/90 p-1 text-red-600 opacity-0 transition group-hover:opacity-100"
                        aria-label="Hapus foto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
