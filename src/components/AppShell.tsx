"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import {
  LayoutDashboard, Calculator, Route as RouteIcon, Users, Building2, Truck, UserSquare2,
  Receipt, Map, SlidersHorizontal, Shield, LogOut, Container, Menu, X, Send, Banknote, FileText, FileCheck2, Landmark,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABEL, type Role } from "@/lib/types";
import Logo from "@/components/Logo";
import ChatDock from "@/components/chat/ChatDock";

type Me = { id: string; role: Role; name: string; email: string };
const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;

type NavItem = { href: string; label: string; icon: any; roles: Role[] };
const STAFF: Role[] = ["owner", "operational", "marketing"];
const OPS: Role[] = ["owner", "operational"];

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Operasional",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: STAFF },
      { href: "/kalkulator", label: "Kalkulator & Trip Baru", icon: Calculator, roles: STAFF },
      { href: "/trips", label: "Daftar Trip", icon: RouteIcon, roles: STAFF },
      { href: "/dispatch", label: "Dispatch", icon: Send, roles: OPS },
      { href: "/uang-jalan", label: "Uang Jalan", icon: Banknote, roles: OPS },
    ],
  },
  {
    title: "Keuangan",
    items: [
      { href: "/proforma", label: "Proforma Invoice", icon: FileText, roles: STAFF },
      { href: "/invoice", label: "Invoice", icon: FileCheck2, roles: STAFF },
    ],
  },
  {
    title: "Master Data",
    items: [
      { href: "/master/customers", label: "Customer", icon: Users, roles: STAFF },
      { href: "/master/vendors", label: "Vendor Sewa Unit", icon: Building2, roles: OPS },
      { href: "/master/fleet-types", label: "Tipe Armada", icon: Container, roles: STAFF },
      { href: "/master/vehicles", label: "Unit (Sewa)", icon: Truck, roles: STAFF },
      { href: "/master/drivers", label: "Driver", icon: UserSquare2, roles: OPS },
      { href: "/master/toll-rates", label: "Tarif Tol", icon: Receipt, roles: STAFF },
      { href: "/master/routes", label: "Rute", icon: Map, roles: STAFF },
    ],
  },
  {
    title: "Pengaturan",
    items: [
      { href: "/master/settings", label: "Parameter Biaya", icon: SlidersHorizontal, roles: STAFF },
      { href: "/perusahaan", label: "Profil Perusahaan", icon: Landmark, roles: STAFF },
      { href: "/master/users", label: "Pengguna & Role", icon: Shield, roles: ["owner"] },
    ],
  },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.replace("/login");
        return;
      }
      const { data: p } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
      const role = (p?.role as Role) ?? "driver";
      if (role === "driver") {
        router.replace("/driver"); // driver memakai aplikasi mobile sendiri
        return;
      }
      setMe({
        id: data.user.id,
        role,
        name: p?.full_name || data.user.email || "User",
        email: data.user.email || "",
      });
    })();
  }, [supabase, router]);

  useEffect(() => setOpen(false), [pathname]);

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (!me) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-mist-500">Memuat...</div>
    );
  }

  const sidebar = (
    <aside className="flex h-full w-64 flex-col bg-ink text-white">
      <div className="border-b border-ink-700 px-5 py-5">
        <Logo className="h-9" />
        <div className="mt-2 text-[11px] font-medium uppercase tracking-wider text-mist-500">Transport Management System</div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map((g) => {
          const items = g.items.filter((i) => i.roles.includes(me.role));
          if (!items.length) return null;
          return (
            <div key={g.title} className="mt-4">
              <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-mist-500">{g.title}</div>
              {items.map((i) => {
                const active = pathname === i.href || pathname.startsWith(i.href + "/");
                const Icon = i.icon;
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    className={clsx(
                      "mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                      active ? "bg-brand text-white" : "text-mist-300 hover:bg-ink-700 hover:text-white"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {i.label}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-ink-700 p-4">
        <div className="mb-3">
          <div className="truncate text-sm font-semibold">{me.name}</div>
          <span className="mt-1 inline-block rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-semibold text-brand">
            {ROLE_LABEL[me.role]}
          </span>
        </div>
        <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-mist-300 hover:bg-ink-700 hover:text-white">
          <LogOut className="h-4 w-4" /> Keluar
        </button>
      </div>
    </aside>
  );

  return (
    <MeCtx.Provider value={me}>
      <div className="flex min-h-screen">
        <div className="sticky top-0 hidden h-screen lg:block">{sidebar}</div>

        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
            <div className="absolute left-0 top-0 h-full">{sidebar}</div>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex items-center gap-3 bg-ink px-4 py-3 lg:hidden">
            <button onClick={() => setOpen(!open)} aria-label="Menu" className="text-white">
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Logo className="h-7" />
          </header>
          <main className="mx-auto max-w-7xl p-4 lg:p-8">{children}</main>
        </div>
        <ChatDock meId={me.id} />
      </div>
    </MeCtx.Provider>
  );
}