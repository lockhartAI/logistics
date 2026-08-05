"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, History, User, Phone, LogOut, Wifi, WifiOff, ArrowLeftCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { HarbourTaxiLogo } from "./HarbourTaxiLogo";
import type { DriverStatus } from "@/lib/types";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/driver", icon: LayoutDashboard },
  { label: "Job History", href: "/driver/history", icon: History },
  { label: "Profile", href: "/driver/profile", icon: User },
];

function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/driver" && pathname.startsWith(`${href}/`));
}

interface DriverShellProps {
  driverName: string;
  driverInitials: string;
  vehicleModel: string | null;
  vehicleRego: string | null;
  status: DriverStatus;
  online: boolean;
  statusBusy: boolean;
  onToggleOnline: () => void;
  dispatcherPhone: string | null;
  readOnly?: boolean;
  onReturnToAdmin?: () => void;
  children: React.ReactNode;
}

// Desktop: a real left sidebar (like the operator dashboard's). Mobile: a
// slim fixed bottom nav bar, safe-area aware — the map itself is the
// mobile background, this is just wayfinding chrome on top of it.
export function DriverShell({
  driverName,
  driverInitials,
  vehicleModel,
  vehicleRego,
  status,
  online,
  statusBusy,
  onToggleOnline,
  dispatcherPhone,
  readOnly = false,
  onReturnToAdmin,
  children,
}: DriverShellProps) {
  const isAvailable = status === "available";
  const isOnJob = status === "on-job";
  // Job History/Profile resolve "the signed-in driver" via auth_user_id,
  // which is the admin's own id while impersonating, not the driver being
  // viewed — those pages would silently show the wrong data (or bounce),
  // so the nav to them is hidden rather than left to fail confusingly.
  // Dashboard stays reachable via the "Return"/re-entry flow only.
  const visibleNavItems = readOnly ? [] : NAV_ITEMS;
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex h-full w-full flex-col md:flex-row">
      <aside className="hidden w-[300px] shrink-0 flex-col border-r border-white/10 bg-black md:flex driver-safe-top driver-safe-bottom">
        <div className="flex items-center gap-2.5 px-5 py-4">
          <HarbourTaxiLogo size={26} />
          <div>
            <p className="text-sm font-bold leading-none">HCC</p>
            <p className="text-[11px] leading-tight text-white/40">Harbour City Cabs</p>
          </div>
        </div>

        <div className="mx-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-semibold">
            {driverInitials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{driverName}</p>
            <p className="truncate text-xs text-white/40">
              {vehicleModel ?? "No vehicle"}
              {vehicleRego ? ` · ${vehicleRego}` : ""}
            </p>
            <p className={`mt-0.5 flex items-center gap-1 text-[11px] ${online ? "text-emerald-400" : "text-amber-300"}`}>
              {online ? <Wifi size={11} /> : <WifiOff size={11} />}
              {online ? "Connected" : "Offline"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleOnline}
          disabled={statusBusy || isOnJob}
          aria-pressed={isAvailable || isOnJob}
          className={`mx-4 mt-2.5 flex items-center justify-between rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
            isAvailable || isOnJob ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-400" : "border-white/10 bg-white/5 text-white/60"
          } ${statusBusy || isOnJob ? "opacity-80" : "hover:bg-white/10"}`}
        >
          <span>{isOnJob ? "On a trip" : isAvailable ? "Available" : "Offline"}</span>
          <span
            className={`h-2.5 w-2.5 rounded-full ${isAvailable || isOnJob ? "bg-emerald-400 driver-pulse" : "bg-white/30"}`}
          />
        </button>

        <nav className="mt-4 flex-1 space-y-1 px-3">
          {visibleNavItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  active ? "bg-emerald-500/15 text-emerald-400" : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                <item.icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-col gap-1.5 border-t border-white/10 p-3">
          {dispatcherPhone && (
            <a
              href={`tel:${dispatcherPhone}`}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/70 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Phone size={16} />
              Contact Dispatch
            </a>
          )}
          {readOnly ? (
            <button
              type="button"
              onClick={onReturnToAdmin}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-accent transition-colors hover:bg-white/5"
            >
              <ArrowLeftCircle size={16} />
              Return to Master Admin
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-red-400 transition-colors hover:bg-white/5 disabled:opacity-60"
            >
              <LogOut size={16} />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          )}
        </div>
      </aside>

      {/* pb reserves real space for the fixed mobile bottom nav below, so
          map/bottom-sheet content never renders underneath it. */}
      <div className="relative flex flex-1 flex-col overflow-hidden pb-[calc(60px+env(safe-area-inset-bottom,0px))] md:pb-0">
        {children}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-white/10 bg-black/95 px-2 py-1.5 backdrop-blur md:hidden driver-safe-bottom driver-safe-x">
        {visibleNavItems.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] ${
                active ? "text-emerald-400" : "text-white/50"
              }`}
            >
              <item.icon size={19} />
              {item.label === "Job History" ? "History" : item.label}
            </Link>
          );
        })}
        {dispatcherPhone && (
          <a href={`tel:${dispatcherPhone}`} className="flex flex-1 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] text-white/50">
            <Phone size={19} />
            Dispatch
          </a>
        )}
      </nav>
    </div>
  );
}
