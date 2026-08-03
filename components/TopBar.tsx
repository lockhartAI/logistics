"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Bell, Menu, ChevronDown, LogOut, Settings } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ThemeToggle } from "@/components/ThemeToggle";

interface TopBarProps {
  onMenuClick: () => void;
  operatorName: string;
  operatorEmail: string;
  operatorInitials: string;
}

export function TopBar({ onMenuClick, operatorName, operatorEmail, operatorInitials }: TopBarProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-3 border-b border-border bg-panel px-3 md:px-4">
      <button
        type="button"
        onClick={onMenuClick}
        className="flex h-9 w-9 items-center justify-center rounded-md text-text-secondary hover:bg-panel-elevated hover:text-text-primary md:hidden"
        aria-label="Open navigation"
      >
        <Menu size={20} />
      </button>

      <div className="relative min-w-0 flex-1 lg:max-w-md">
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
        />
        <input
          type="text"
          placeholder="Search jobs, drivers, addresses…"
          className="w-full rounded-md border border-border bg-panel-inset py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-border-strong focus:outline-none focus:ring-1 focus:ring-accent/40"
        />
      </div>

      <div className="flex-1" />

      <ThemeToggle />

      <button
        type="button"
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
        aria-label="Notifications"
      >
        <Bell size={18} />
        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-status-orange ring-2 ring-panel" />
      </button>

      <div className="mx-1 hidden h-6 w-px bg-border sm:block" />

      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="flex items-center gap-2 rounded-md py-1.5 pl-1.5 pr-2 hover:bg-panel-elevated"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
            {operatorInitials}
          </div>
          <div className="hidden text-left sm:block">
            <p className="max-w-[140px] truncate text-sm font-medium leading-tight text-text-primary">
              {operatorName}
            </p>
            <p className="flex items-center gap-1 text-xs leading-tight text-status-green">
              <span className="h-1.5 w-1.5 rounded-full bg-status-green" />
              On Shift
            </p>
          </div>
          <ChevronDown size={14} className="hidden text-text-muted sm:block" />
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 top-full z-50 mt-2 w-52 rounded-md border border-border bg-panel-elevated py-1.5 shadow-lg">
              <div className="border-b border-border px-3 py-2">
                <p className="truncate text-sm font-medium text-text-primary">{operatorName}</p>
                <p className="truncate text-xs text-text-muted">{operatorEmail}</p>
              </div>
              <Link
                href="/settings"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-panel hover:text-text-primary"
              >
                <Settings size={14} />
                System Settings
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-status-red hover:bg-panel disabled:opacity-60"
              >
                <LogOut size={14} />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
