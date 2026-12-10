"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, WifiOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clearCache } from "@/lib/driver";
import Logo from "@/components/Logo";
import InstallPrompt from "@/components/InstallPrompt";
import ChatDock from "@/components/chat/ChatDock";

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [online, setOnline] = useState(true);
  const [uid, setUid] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUid(data.user?.id ?? null));
  }, [supabase]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  async function logout() {
    await supabase.auth.signOut();
    clearCache();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-mist-100 pb-10">
      <header className="sticky top-0 z-30 flex items-center justify-between bg-ink px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Logo className="h-7" />
        <button onClick={logout} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-mist-300 hover:bg-ink-700 hover:text-white">
          <LogOut className="h-4 w-4" /> Keluar
        </button>
      </header>
      {!online && (
        <div className="flex items-center gap-2 bg-yellow-100 px-4 py-2 text-xs font-semibold text-yellow-800">
          <WifiOff className="h-4 w-4" /> Tidak ada sinyal. Anda melihat data terakhir; aksi butuh koneksi.
        </div>
      )}
      <main className="mx-auto max-w-md p-4">
        <InstallPrompt />
        {children}
      </main>
      {uid && <ChatDock meId={uid} />}
    </div>
  );
}