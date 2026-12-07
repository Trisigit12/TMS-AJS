"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

const KEY = "ajs.install.dismissed";

export default function InstallPrompt() {
  const [evt, setEvt] = useState<any>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
    if (standalone) return;
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      /* abaikan */
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos) {
      setIos(true);
      setShow(true);
    }
    const h = (e: Event) => {
      e.preventDefault();
      setEvt(e);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (!show) return null;

  function dismiss() {
    setShow(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* abaikan */
    }
  }

  async function install() {
    if (!evt) return;
    evt.prompt();
    await evt.userChoice;
    setEvt(null);
    setShow(false);
  }

  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-brand-100 bg-brand-50 p-3 text-sm text-ink-700">
      <Download className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
      <div className="flex-1">
        <div className="font-semibold">Pasang aplikasi di HP</div>
        {ios ? (
          <p className="mt-0.5 text-xs">Tekan tombol Bagikan di Safari, lalu pilih "Tambah ke Layar Utama".</p>
        ) : (
          <button onClick={install} className="mt-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white">
            Pasang sekarang
          </button>
        )}
      </div>
      <button onClick={dismiss} aria-label="Tutup"><X className="h-4 w-4" /></button>
    </div>
  );
}
