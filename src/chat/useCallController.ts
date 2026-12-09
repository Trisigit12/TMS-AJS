"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CallSession, callSupported, END_MESSAGE, type CallPhase, type EndReason, type Signal } from "@/lib/call";

export type Peer = { id: string; name: string };
type Incoming = { callId: string; peer: Peer; offer: RTCSessionDescriptionInit; buffered: Signal[] };

const OFFER_MAX_AGE_MS = 50_000;

// Nada dering sederhana (WebAudio). Bisa diblokir browser sebelum ada interaksi; kegagalan diabaikan.
function useRingtone() {
  const ref = useRef<{ ctx: AudioContext; timer: ReturnType<typeof setInterval> } | null>(null);
  const stop = useCallback(() => {
    if (!ref.current) return;
    clearInterval(ref.current.timer);
    ref.current.ctx.close().catch(() => {});
    ref.current = null;
    try { navigator.vibrate?.(0); } catch { /* */ }
  }, []);
  const start = useCallback(() => {
    if (ref.current) return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const beep = () => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + 0.35);
        try { navigator.vibrate?.([300, 200, 300]); } catch { /* */ }
      };
      beep();
      ref.current = { ctx, timer: setInterval(beep, 2000) };
    } catch { /* tanpa nada dering */ }
  }, []);
  useEffect(() => stop, [stop]);
  return useMemo(() => ({ start, stop }), [start, stop]);
}

export function useCallController(supabase: SupabaseClient, meId: string, onLogged?: () => void) {
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [peer, setPeer] = useState<Peer | null>(null);
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState("");
  const [remote, setRemote] = useState<MediaStream | null>(null);

  const sessionRef = useRef<CallSession | null>(null);
  const incomingRef = useRef<Incoming | null>(null);
  const phaseRef = useRef<CallPhase>("idle");
  const seen = useRef<Set<number>>(new Set());
  const lastId = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ring = useRingtone();

  const setPhaseBoth = (p: CallPhase) => { phaseRef.current = p; setPhase(p); };
  const flash = useCallback((t: string) => {
    setNotice(t);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 5000);
  }, []);

  const sendSignal = useCallback(async (to: string, callId: string, kind: string, payload: any) => {
    const { error } = await supabase.rpc("call_signal_send", { p_to: to, p_call: callId, p_kind: kind, p_payload: payload ?? {} });
    if (error) throw new Error(error.message);
  }, [supabase]);

  const logCall = useCallback(async (to: string, status: string, secs: number) => {
    await supabase.rpc("chat_log_call", { p_to: to, p_status: status, p_seconds: secs });
    onLogged?.();
  }, [supabase, onLogged]);

  const resetAll = useCallback(() => {
    sessionRef.current = null;
    incomingRef.current = null;
    ring.stop();
    setRemote(null); setMuted(false); setSeconds(0); setPeer(null);
    setPhaseBoth("idle");
  }, [ring]);

  // ---- Memulai panggilan keluar ----
  const call = useCallback(async (p: Peer) => {
    if (phaseRef.current !== "idle") return;
    if (!callSupported()) return flash(END_MESSAGE.unsupported);
    const callId = crypto.randomUUID();
    setPeer(p); setDirection("out"); setNotice("");
    const s = new CallSession({
      callId, initiator: true,
      send: (kind, payload) => sendSignal(p.id, callId, kind, payload),
      onPhase: (ph) => { if (sessionRef.current?.callId === callId || ph === "calling") setPhaseBoth(ph === "ended" ? "idle" : ph); },
      onRemoteStream: setRemote,
      onEnd: (reason: EndReason, answered, secs) => {
        if (reason !== "mic-denied" && reason !== "unsupported") {
          const status = answered ? "answered" : reason === "rejected" ? "rejected" : reason === "busy" ? "busy"
            : reason === "failed" ? "failed" : "missed";
          logCall(p.id, status, secs).catch(() => {});
        }
        flash(answered ? `Panggilan selesai (${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")})` : END_MESSAGE[reason]);
        resetAll();
      },
    });
    sessionRef.current = s;
    await s.startCall();
  }, [flash, logCall, resetAll, sendSignal]);

  // ---- Terima / tolak panggilan masuk ----
  const accept = useCallback(async () => {
    const inc = incomingRef.current;
    if (!inc) return;
    ring.stop();
    incomingRef.current = null;
    const s = new CallSession({
      callId: inc.callId, initiator: false,
      send: (kind, payload) => sendSignal(inc.peer.id, inc.callId, kind, payload),
      onPhase: (ph) => setPhaseBoth(ph === "ended" ? "idle" : ph),
      onRemoteStream: setRemote,
      onEnd: (reason, answered, secs) => {
        flash(answered ? `Panggilan selesai (${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")})` : END_MESSAGE[reason]);
        resetAll();
      },
    });
    sessionRef.current = s;
    await s.acceptCall(inc.offer, inc.buffered);
  }, [flash, resetAll, ring, sendSignal]);

  const reject = useCallback(async () => {
    const inc = incomingRef.current;
    if (!inc) return;
    incomingRef.current = null;
    sendSignal(inc.peer.id, inc.callId, "reject", {}).catch(() => {});
    resetAll();
  }, [resetAll, sendSignal]);

  const hangup = useCallback(() => {
    if (sessionRef.current) sessionRef.current.hangup();
    else if (incomingRef.current) reject();
  }, [reject]);

  const toggleMute = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return;
    const next = !s.isMuted;
    s.setMuted(next);
    setMuted(next);
  }, []);

  // ---- Sinyal masuk ----
  const onSignal = useCallback((row: any, nameOf: (id: string) => string) => {
    if (!row || typeof row.id !== "number") return;
    if (row.id > lastId.current) lastId.current = row.id;
    if (seen.current.has(row.id)) return;
    seen.current.add(row.id);
    if (seen.current.size > 500) seen.current = new Set(Array.from(seen.current).slice(-200));

    const sig: Signal = { id: row.id, call_id: row.call_id, from_id: row.from_id, kind: row.kind, payload: row.payload, created_at: row.created_at };
    const inc = incomingRef.current;

    if (sig.kind === "offer") {
      if (sig.created_at && Date.now() - new Date(sig.created_at).getTime() > OFFER_MAX_AGE_MS) return; // basi
      if (sessionRef.current || inc) {
        if (inc?.callId === sig.call_id || sessionRef.current?.callId === sig.call_id) return; // duplikat
        sendSignal(sig.from_id, sig.call_id, "busy", {}).catch(() => {});
        return;
      }
      const p = { id: sig.from_id, name: nameOf(sig.from_id) };
      incomingRef.current = { callId: sig.call_id, peer: p, offer: sig.payload, buffered: [] };
      setPeer(p); setDirection("in"); setNotice("");
      setPhaseBoth("ringing");
      ring.start();
      return;
    }
    if (inc && inc.callId === sig.call_id) {
      if (sig.kind === "ice") inc.buffered.push(sig);
      else if (sig.kind === "hangup") {
        flash(`Panggilan tak terjawab dari ${inc.peer.name}`);
        resetAll();
      }
      return;
    }
    if (sessionRef.current && sessionRef.current.callId === sig.call_id) sessionRef.current.handleSignal(sig);
  }, [flash, resetAll, ring, sendSignal]);

  // Timer durasi
  useEffect(() => {
    if (phase !== "active") return;
    const t0 = Date.now();
    setSeconds(0);
    const i = setInterval(() => setSeconds(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(i);
  }, [phase]);

  // Tutup panggilan saat tab ditutup
  useEffect(() => {
    const h = () => sessionRef.current?.hangup();
    window.addEventListener("pagehide", h);
    return () => { window.removeEventListener("pagehide", h); sessionRef.current?.hangup(); };
  }, []);

  return { phase, peer, direction, muted, seconds, notice, remote, call, accept, reject, hangup, toggleMute, onSignal, lastId, setNotice };
}