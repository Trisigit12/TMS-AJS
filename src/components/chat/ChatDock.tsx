"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, X, ArrowLeft, Phone, Send, PhoneMissed, PhoneCall } from "lucide-react";
import clsx from "clsx";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { useCallController } from "./useCallController";
import CallOverlay from "./CallOverlay";

type Contact = {
  id: string; name: string; role: Role; online: boolean; last_seen: string | null;
  unread: number; last_body: string | null; last_at: string | null;
};
type Msg = { id: string; sender_id: string; recipient_id: string; kind: "text" | "call"; body: string; created_at: string };

const hhmm = (d: string) => new Date(d).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const dayLabel = (d: string) => new Date(d).toLocaleDateString("id-ID", { day: "2-digit", month: "short" });

/** Chat 1-ke-1 + panggilan suara untuk semua role. Dipasang di AppShell (staf) dan layout driver. */
export default function ChatDock({ meId }: { meId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [active, setActive] = useState<Contact | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ name: string; body: string } | null>(null);
  const [q, setQ] = useState("");

  const activeRef = useRef<Contact | null>(null);
  const openRef = useRef(false);
  const contactsRef = useRef<Contact[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const baseTitle = useRef<string>("");
  activeRef.current = active;
  openRef.current = open;
  contactsRef.current = contacts;

  const nameOf = useCallback((id: string) => contactsRef.current.find((c) => c.id === id)?.name ?? "Pengguna", []);

  const loadDirectory = useCallback(async () => {
    const { data, error } = await supabase.rpc("chat_directory");
    if (!error && Array.isArray(data)) setContacts(data as Contact[]);
  }, [supabase]);

  const loadMsgs = useCallback(async (peerId: string) => {
    const { data, error } = await supabase
      .from("chat_messages")
      .select("id,sender_id,recipient_id,kind,body,created_at")
      .or(`and(sender_id.eq.${meId},recipient_id.eq.${peerId}),and(sender_id.eq.${peerId},recipient_id.eq.${meId})`)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return setError(error.message);
    setMsgs(((data ?? []) as Msg[]).reverse());
  }, [supabase, meId]);

  const markRead = useCallback(async (peerId: string) => {
    await supabase.rpc("chat_mark_read", { p_from: peerId });
    setContacts((cs) => cs.map((c) => (c.id === peerId ? { ...c, unread: 0 } : c)));
  }, [supabase]);

  const call = useCallController(supabase, meId, () => {
    loadDirectory();
    if (activeRef.current) loadMsgs(activeRef.current.id);
  });
  const { onSignal, lastId } = call;

  // ---- Kehadiran + direktori ----
  useEffect(() => {
    baseTitle.current = document.title;
    const beat = () => { if (document.visibilityState === "visible") supabase.rpc("chat_heartbeat").then(() => {}); };
    beat(); loadDirectory();
    const i1 = setInterval(beat, 30000);
    const i2 = setInterval(loadDirectory, 30000);
    const vis = () => { beat(); loadDirectory(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(i1); clearInterval(i2); document.removeEventListener("visibilitychange", vis); };
  }, [supabase, loadDirectory]);

  // ---- Realtime pesan ----
  useEffect(() => {
    const onNew = (m: Msg) => {
      const peerId = m.sender_id === meId ? m.recipient_id : m.sender_id;
      const a = activeRef.current;
      if (a && a.id === peerId && openRef.current) {
        setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
        if (m.sender_id !== meId) markRead(peerId);
      } else if (m.sender_id !== meId && m.kind === "text") {
        setToast({ name: nameOf(m.sender_id), body: m.body });
        setTimeout(() => setToast(null), 5000);
      }
      loadDirectory();
    };
    const ch = supabase.channel("chat-" + meId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `recipient_id=eq.${meId}` }, (e) => onNew(e.new as Msg))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `sender_id=eq.${meId}` }, (e) => onNew(e.new as Msg))
      .subscribe();
    // Cadangan bila realtime terputus: segarkan pesan terbuka tiap 15 dtk
    const poll = setInterval(() => { if (openRef.current && activeRef.current) loadMsgs(activeRef.current.id); }, 15000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [supabase, meId, loadDirectory, loadMsgs, markRead, nameOf]);

  // ---- Sinyal panggilan: realtime + polling cadangan ----
  useEffect(() => {
    let alive = true;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    (async () => {
      const { data: latest } = await supabase.from("call_signals").select("id").order("id", { ascending: false }).limit(1);
      if (!alive) return;
      lastId.current = latest?.[0]?.id ?? 0;
      await loadDirectory();
      if (!alive) return;
      ch = supabase.channel("calls-" + meId)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_signals", filter: `to_id=eq.${meId}` }, (e) => onSignal(e.new, nameOf))
        .subscribe();
      poll = setInterval(async () => {
        const { data } = await supabase.from("call_signals").select("*").gt("id", lastId.current).order("id");
        (data ?? []).forEach((r) => onSignal(r, nameOf));
      }, 3000);
    })();
    return () => { alive = false; if (ch) supabase.removeChannel(ch); if (poll) clearInterval(poll); };
  }, [supabase, meId, onSignal, lastId, loadDirectory, nameOf]);

  // ---- Judul tab: (n) pesan belum dibaca ----
  const totalUnread = contacts.reduce((a, c) => a + c.unread, 0);
  useEffect(() => {
    const base = baseTitle.current || document.title.replace(/^\(\d+\)\s/, "");
    document.title = totalUnread > 0 ? `(${totalUnread}) ${base}` : base;
  }, [totalUnread]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [msgs, active, open]);

  async function openThread(c: Contact) {
    setActive(c); setMsgs([]); setError(""); setText("");
    await loadMsgs(c.id);
    if (c.unread > 0) markRead(c.id);
  }

  async function send() {
    const body = text.trim();
    if (!body || !active || sending) return;
    setSending(true); setError("");
    const { data, error } = await supabase.rpc("chat_send", { p_to: active.id, p_body: body });
    setSending(false);
    if (error) return setError(error.message);
    setText("");
    setMsgs((cur) => (cur.some((x) => x.id === data) ? cur : [...cur, { id: data as string, sender_id: meId, recipient_id: active.id, kind: "text", body, created_at: new Date().toISOString() }]));
    loadDirectory();
  }

  const shown = contacts.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const busy = call.phase !== "idle";

  return (
    <>
      <CallOverlay
        phase={call.phase} peerName={call.peer?.name ?? ""} direction={call.direction} muted={call.muted}
        seconds={call.seconds} remote={call.remote} notice={call.notice}
        onAccept={call.accept} onReject={call.reject} onHangup={call.hangup} onMute={call.toggleMute}
      />

      {toast && !open && (
        <button onClick={() => { setOpen(true); setToast(null); }}
          className="fixed bottom-20 right-4 z-40 max-w-[16rem] rounded-xl bg-ink px-4 py-3 text-left text-sm text-white shadow-xl">
          <div className="font-bold text-brand">{toast.name}</div>
          <div className="line-clamp-2 text-mist-300">{toast.body}</div>
        </button>
      )}

      <button onClick={() => setOpen((o) => !o)} aria-label="Chat"
        className="no-print fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-lg hover:bg-brand-600">
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {!open && totalUnread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-ink px-1 text-[11px] font-bold">{totalUnread > 99 ? "99+" : totalUnread}</span>
        )}
      </button>

      {open && (
        <div className="no-print fixed inset-x-2 bottom-20 top-16 z-40 flex flex-col overflow-hidden rounded-2xl border border-mist-200 bg-white shadow-2xl sm:inset-x-auto sm:right-4 sm:top-auto sm:h-[34rem] sm:w-96">
          {!active ? (
            <>
              <div className="bg-ink px-4 py-3 text-white">
                <div className="font-bold">Chat & Telepon</div>
                <div className="text-xs text-mist-300">{contacts.filter((c) => c.online).length} online</div>
              </div>
              {contacts.length > 6 && (
                <div className="border-b border-mist-200 p-2"><input className="input" placeholder="Cari nama..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
              )}
              <div className="flex-1 overflow-y-auto">
                {shown.length === 0 && <div className="p-4 text-sm text-mist-500">Belum ada pengguna lain.</div>}
                {shown.map((c) => (
                  <button key={c.id} onClick={() => openThread(c)} className="flex w-full items-center gap-3 border-b border-mist-200 px-4 py-3 text-left hover:bg-mist-100">
                    <div className="relative">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">{c.name.charAt(0).toUpperCase()}</div>
                      <span className={clsx("absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white", c.online ? "bg-green-500" : "bg-mist-300")} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="truncate text-sm font-semibold">{c.name} <span className="text-xs font-normal text-mist-500">{ROLE_LABEL[c.role]}</span></div>
                        {c.last_at && <div className="shrink-0 text-[11px] text-mist-500">{hhmm(c.last_at)}</div>}
                      </div>
                      <div className="truncate text-xs text-mist-500">{c.last_body ?? (c.online ? "Online" : "Offline")}</div>
                    </div>
                    {c.unread > 0 && <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">{c.unread}</span>}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 bg-ink px-3 py-3 text-white">
                <button onClick={() => { setActive(null); loadDirectory(); }} aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></button>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{active.name}</div>
                  <div className="text-xs text-mist-300">{ROLE_LABEL[active.role]} - {contacts.find((c) => c.id === active.id)?.online ? "online" : "offline"}</div>
                </div>
                <button
                  onClick={() => call.call({ id: active.id, name: active.name })}
                  disabled={busy || !contacts.find((c) => c.id === active.id)?.online}
                  title={contacts.find((c) => c.id === active.id)?.online ? "Telepon" : "Offline, tidak bisa ditelepon"}
                  aria-label="Telepon"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-green-600 hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40">
                  <Phone className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto bg-mist-100 p-3">
                {msgs.length === 0 && <div className="py-8 text-center text-xs text-mist-500">Belum ada pesan. Mulai percakapan.</div>}
                {msgs.map((m, i) => {
                  const mine = m.sender_id === meId;
                  const newDay = i === 0 || dayLabel(msgs[i - 1].created_at) !== dayLabel(m.created_at);
                  return (
                    <div key={m.id}>
                      {newDay && <div className="my-2 text-center text-[11px] font-semibold text-mist-500">{dayLabel(m.created_at)}</div>}
                      {m.kind === "call" ? (
                        <div className="flex items-center justify-center gap-1.5 py-1 text-xs text-mist-500">
                          {m.body.includes("tidak terjawab") || m.body.includes("ditolak") || m.body.includes("gagal") || m.body.includes("sibuk")
                            ? <PhoneMissed className="h-3.5 w-3.5 text-red-500" /> : <PhoneCall className="h-3.5 w-3.5 text-green-600" />}
                          {m.body} - {hhmm(m.created_at)}
                        </div>
                      ) : (
                        <div className={clsx("flex", mine ? "justify-end" : "justify-start")}>
                          <div className={clsx("max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm", mine ? "rounded-br-sm bg-brand text-white" : "rounded-bl-sm bg-white text-ink shadow-sm")}>
                            {m.body}
                            <div className={clsx("mt-0.5 text-right text-[10px]", mine ? "text-white/80" : "text-mist-500")}>{hhmm(m.created_at)}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={bottom} />
              </div>
              {error && <div className="bg-red-50 px-3 py-1.5 text-xs text-red-700">{error}</div>}
              <div className="flex items-end gap-2 border-t border-mist-200 bg-white p-2">
                <textarea
                  className="input max-h-28 min-h-[2.5rem] flex-1 resize-none" rows={1} maxLength={2000} placeholder="Tulis pesan..."
                  value={text} onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                />
                <button onClick={send} disabled={sending || !text.trim()} aria-label="Kirim" className="btn-primary h-10 w-10 !p-0"><Send className="h-4 w-4" /></button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}