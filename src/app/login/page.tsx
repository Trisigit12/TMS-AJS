"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Logo from "@/components/Logo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      setError("Email atau password salah.");
      setLoading(false);
      return;
    }
    const { data: p } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
    router.replace(p?.role === "driver" ? "/driver" : "/dashboard");
    router.refresh();
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink px-4">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(249,115,22,0.20),transparent_55%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-transparent via-brand to-transparent opacity-70" />
      <div className="relative w-full max-w-sm">
        <div className="mb-10 text-center">
          <Logo className="mx-auto h-16 sm:h-20 drop-shadow-[0_8px_30px_rgba(249,115,22,0.25)]" />
          <p className="mt-5 text-xs font-medium uppercase tracking-[0.25em] text-mist-500">Transport Management System</p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4 rounded-2xl bg-white p-7 shadow-2xl ring-1 ring-white/10">
          <div>
            <h1 className="text-lg font-bold">Masuk ke akun Anda</h1>
            <p className="mt-0.5 text-sm text-mist-500">Gunakan email dan password yang diberikan Owner.</p>
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full py-2.5" disabled={loading}>
            {loading ? "Masuk..." : "Masuk"}
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-mist-500">&copy; PT Ada Jalan Saudara</p>
      </div>
    </main>
  );
}
