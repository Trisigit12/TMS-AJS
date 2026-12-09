// Panggilan suara 1-ke-1 memakai WebRTC. File ini TIDAK bergantung pada React atau Supabase,
// jadi bisa diuji terpisah. Sinyal (offer/answer/ice) dikirim lewat fungsi `send` yang disuntikkan.

export type SignalKind = "offer" | "answer" | "ice" | "hangup" | "reject" | "busy";
export type Signal = { id?: number; call_id: string; from_id: string; kind: SignalKind; payload: any; created_at?: string };

export type CallPhase = "idle" | "calling" | "ringing" | "connecting" | "active" | "ended";
export type EndReason = "hangup" | "remote-hangup" | "rejected" | "busy" | "failed" | "timeout" | "mic-denied" | "unsupported";

export function getIceServers(): RTCIceServer[] {
  try {
    const raw = process.env.NEXT_PUBLIC_ICE_SERVERS;
    if (raw) {
      const v = JSON.parse(raw);
      if (Array.isArray(v) && v.length) return v;
    }
  } catch { /* abaikan, pakai default */ }
  return [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
}

export function callSupported(): boolean {
  return typeof window !== "undefined" && !!window.RTCPeerConnection && !!navigator.mediaDevices?.getUserMedia;
}

export const END_MESSAGE: Record<EndReason, string> = {
  hangup: "Panggilan selesai",
  "remote-hangup": "Panggilan diakhiri lawan bicara",
  rejected: "Panggilan ditolak",
  busy: "Lawan bicara sedang dalam panggilan lain",
  failed: "Koneksi gagal. Jaringan mungkin memblokir panggilan suara.",
  timeout: "Tidak dijawab",
  "mic-denied": "Mikrofon tidak bisa diakses. Izinkan mikrofon di browser lalu coba lagi.",
  unsupported: "Browser ini tidak mendukung panggilan suara (butuh HTTPS).",
};

type Opts = {
  callId: string;
  initiator: boolean;
  iceServers?: RTCIceServer[];
  send: (kind: SignalKind, payload: any) => Promise<void>;
  onPhase: (p: CallPhase) => void;
  onRemoteStream: (s: MediaStream) => void;
  onEnd: (reason: EndReason, answered: boolean, seconds: number) => void;
  ringTimeoutMs?: number;
  connectTimeoutMs?: number;
};

export class CallSession {
  readonly callId: string;
  private o: Opts;
  private pc: RTCPeerConnection | null = null;
  private local: MediaStream | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private remoteSet = false;
  private ended = false;
  private answered = false;
  private startedAt = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private disconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(o: Opts) { this.o = o; this.callId = o.callId; }

  get isEnded() { return this.ended; }
  get isMuted() { return !!this.local && this.local.getAudioTracks().some((t) => !t.enabled); }

  setMuted(m: boolean) { this.local?.getAudioTracks().forEach((t) => (t.enabled = !m)); }

  private later(fn: () => void, ms: number) { this.timers.push(setTimeout(fn, ms)); }

  private async setup(): Promise<boolean> {
    if (!callSupported()) { this.finish("unsupported", false); return false; }
    try {
      this.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    } catch {
      this.finish("mic-denied", false);
      return false;
    }
    if (this.ended) { this.local.getTracks().forEach((t) => t.stop()); return false; }  // dibatalkan saat menunggu izin mikrofon

    const pc = new RTCPeerConnection({ iceServers: this.o.iceServers ?? getIceServers() });
    this.pc = pc;
    this.local.getTracks().forEach((t) => pc.addTrack(t, this.local!));
    pc.ontrack = (e) => { if (e.streams[0]) this.o.onRemoteStream(e.streams[0]); };
    pc.onicecandidate = (e) => {
      if (e.candidate) this.o.send("ice", e.candidate.toJSON()).catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") {
        if (this.disconnectTimer) { clearTimeout(this.disconnectTimer); this.disconnectTimer = null; }
        if (!this.answered) {
          this.answered = true;
          this.startedAt = Date.now();
          this.o.onPhase("active");
        }
      } else if (s === "disconnected") {
        if (!this.disconnectTimer) this.disconnectTimer = setTimeout(() => this.finish("failed", this.answered), 8000);
      } else if (s === "failed") {
        this.finish("failed", this.answered);
      }
    };
    return true;
  }

  /** Penelepon: ambil mikrofon, buat offer, kirim, lalu menunggu jawaban. */
  async startCall(): Promise<void> {
    this.o.onPhase("calling");
    if (!(await this.setup())) return;
    try {
      const offer = await this.pc!.createOffer();
      await this.pc!.setLocalDescription(offer);
      await this.o.send("offer", { type: offer.type, sdp: offer.sdp });
    } catch {
      this.finish("failed", false);
      return;
    }
    this.later(() => { if (!this.answered && !this.ended) this.finish("timeout", false); }, this.o.ringTimeoutMs ?? 45000);
  }

  /** Penerima: setelah menekan Terima. `offer` = payload offer; `buffered` = sinyal ICE yang tiba saat berdering. */
  async acceptCall(offer: RTCSessionDescriptionInit, buffered: Signal[] = []): Promise<void> {
    this.o.onPhase("connecting");
    if (!(await this.setup())) return;
    try {
      await this.pc!.setRemoteDescription(offer);
      this.remoteSet = true;
      for (const s of buffered) if (s.kind === "ice") this.pendingIce.push(s.payload);
      await this.flushIce();
      const answer = await this.pc!.createAnswer();
      await this.pc!.setLocalDescription(answer);
      await this.o.send("answer", { type: answer.type, sdp: answer.sdp });
    } catch {
      this.finish("failed", false);
      return;
    }
    this.later(() => { if (!this.answered && !this.ended) this.finish("failed", false); }, this.o.connectTimeoutMs ?? 20000);
  }

  private async flushIce() {
    const list = this.pendingIce.splice(0);
    for (const c of list) { try { await this.pc?.addIceCandidate(c); } catch { /* kandidat basi, abaikan */ } }
  }

  /** Sinyal masuk dari lawan bicara (sudah difilter per call_id oleh pemanggil). */
  async handleSignal(s: Signal): Promise<void> {
    if (this.ended || s.call_id !== this.callId) return;
    try {
      if (s.kind === "answer" && this.pc && !this.remoteSet) {
        await this.pc.setRemoteDescription(s.payload);
        this.remoteSet = true;
        this.o.onPhase("connecting");
        await this.flushIce();
        this.later(() => { if (!this.answered && !this.ended) this.finish("failed", false); }, this.o.connectTimeoutMs ?? 20000);
      } else if (s.kind === "ice") {
        if (this.pc && this.remoteSet) { try { await this.pc.addIceCandidate(s.payload); } catch { /* abaikan */ } }
        else this.pendingIce.push(s.payload);
      } else if (s.kind === "hangup") this.finish("remote-hangup", this.answered, false);
      else if (s.kind === "reject") this.finish("rejected", false, false);
      else if (s.kind === "busy") this.finish("busy", false, false);
    } catch {
      this.finish("failed", this.answered);
    }
  }

  /** Tutup panggilan dari sisi kita. */
  hangup(): void { this.finish("hangup", this.answered); }

  private finish(reason: EndReason, answered: boolean, notifyPeer = true) {
    if (this.ended) return;
    this.ended = true;
    this.timers.forEach(clearTimeout);
    if (this.disconnectTimer) clearTimeout(this.disconnectTimer);
    if (notifyPeer && (reason === "hangup" || reason === "timeout" || reason === "failed" || reason === "mic-denied"))
      this.o.send("hangup", {}).catch(() => {});
    const seconds = answered && this.startedAt ? Math.round((Date.now() - this.startedAt) / 1000) : 0;
    try { this.local?.getTracks().forEach((t) => t.stop()); } catch { /* */ }
    try { this.pc?.close(); } catch { /* */ }
    this.pc = null;
    this.o.onPhase("ended");
    this.o.onEnd(reason, answered, seconds);
  }
}