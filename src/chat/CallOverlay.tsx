"use client";

import { useEffect, useRef } from "react";
import { Phone, PhoneOff, Mic, MicOff } from "lucide-react";
import type { CallPhase } from "@/lib/call";

type Props = {
  phase: CallPhase; peerName: string; direction: "out" | "in"; muted: boolean; seconds: number;
  remote: MediaStream | null; notice: string;
  onAccept: () => void; onReject: () => void; onHangup: () => void; onMute: () => void;
};

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function CallOverlay(p: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.srcObject = p.remote;
    if (p.remote) el.play().catch(() => {});
  }, [p.remote]);

  const live = p.phase !== "idle" && p.phase !== "ended";
  const status =
    p.phase === "ringing" ? "Panggilan masuk..." :
    p.phase === "calling" ? "Memanggil..." :
    p.phase === "connecting" ? "Menghubungkan..." :
    p.phase === "active" ? mmss(p.seconds) : "";

  return (
    <>
      <audio ref={audio} autoPlay playsInline />
      {p.notice && !live && (
        <div className="fixed left-1/2 top-4 z-[70] -translate-x-1/2 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white shadow-lg" role="status">
          {p.notice}
        </div>
      )}
      {live && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="Panggilan suara">
          <div className="w-full max-w-xs rounded-2xl bg-ink p-6 text-center text-white shadow-2xl">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand text-3xl font-bold">
              {p.peerName.trim().charAt(0).toUpperCase() || "?"}
            </div>
            <div className="mt-4 text-lg font-bold">{p.peerName}</div>
            <div className="mt-1 text-sm text-mist-300" aria-live="polite">{status}</div>

            <div className="mt-6 flex items-center justify-center gap-5">
              {p.phase === "ringing" ? (
                <>
                  <button onClick={p.onReject} aria-label="Tolak" className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 hover:bg-red-700"><PhoneOff className="h-6 w-6" /></button>
                  <button onClick={p.onAccept} aria-label="Terima" className="flex h-14 w-14 animate-pulse items-center justify-center rounded-full bg-green-600 hover:bg-green-700"><Phone className="h-6 w-6" /></button>
                </>
              ) : (
                <>
                  {(p.phase === "active" || p.phase === "connecting") && (
                    <button onClick={p.onMute} aria-label={p.muted ? "Nyalakan mikrofon" : "Bisukan mikrofon"}
                      className={"flex h-14 w-14 items-center justify-center rounded-full " + (p.muted ? "bg-white text-ink" : "bg-ink-700 hover:bg-ink-800")}>
                      {p.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
                    </button>
                  )}
                  <button onClick={p.onHangup} aria-label="Akhiri" className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 hover:bg-red-700"><PhoneOff className="h-6 w-6" /></button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}