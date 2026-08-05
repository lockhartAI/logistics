"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Radio,
  Map as MapIcon,
  ClipboardList,
  ScrollText,
  Car,
  Settings,
  UserCircle,
  ChevronsLeft,
  ChevronsRight,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { HarbourTaxiLogo } from "@/components/driver/HarbourTaxiLogo";
import { AccountSwitcher, type DriverAccountSummary } from "@/components/AccountSwitcher";

export const navItems = [
  { label: "Live Dispatch", href: "/dispatch", icon: Radio },
  { label: "Fleet Tracking", href: "/fleet-tracking", icon: MapIcon },
  { label: "Booking Queue", href: "/booking-queue", icon: ClipboardList },
  { label: "System Logs", href: "/logs", icon: ScrollText },
  { label: "Fleet Registry", href: "/fleet-registry", icon: Car },
  { label: "System Settings", href: "/settings", icon: Settings },
  { label: "Profile", href: "/profile", icon: UserCircle },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Reuses the driver PWA's brand mark (a location-pin-as-taxi-light glyph),
// recoloured gold, so the two surfaces share one visual identity instead of
// inventing a second logo.
function Brandmark({ size = 24 }: { size?: number }) {
  return <HarbourTaxiLogo size={size} pin="#f0b434" bar="#7a4f0c" glow="#ffe6a1" />;
}

function BrandBlock({ collapsed }: { collapsed: boolean }) {
  return (
    <Link
      href="/dispatch"
      className="group flex items-center gap-3 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-panel-elevated"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black shadow-inner ring-1 ring-white/10 transition-transform duration-200 group-hover:scale-105">
        <Brandmark size={collapsed ? 22 : 24} />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <p className="text-xl font-extrabold leading-none tracking-tight text-text-primary">HCC</p>
          <p className="truncate text-[11px] font-medium leading-tight text-text-muted">Harbour City Cabs</p>
        </div>
      )}
    </Link>
  );
}

interface SidebarIdentityProps {
  operatorName: string;
  operatorEmail: string;
  operatorInitials: string;
  isMasterAdmin: boolean;
  driverAccounts?: DriverAccountSummary[];
}

export function Sidebar({
  collapsed,
  onToggle,
  className = "",
  operatorName,
  operatorEmail,
  operatorInitials,
  isMasterAdmin,
  driverAccounts,
}: {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
} & SidebarIdentityProps) {
  const pathname = usePathname();

  return (
    <motion.aside
      animate={{ width: collapsed ? 72 : 248 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className={`hidden md:flex flex-col shrink-0 border-r border-border bg-panel ${className}`}
    >
      <div className="flex flex-col gap-3 border-b border-border px-3 py-3.5">
        <BrandBlock collapsed={collapsed} />
        {!collapsed && (
          <AccountSwitcher
            operatorName={operatorName}
            operatorEmail={operatorEmail}
            operatorInitials={operatorInitials}
            isMasterAdmin={isMasterAdmin}
            driverAccounts={driverAccounts}
          />
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto scroll-thin px-2 py-3">
        {navItems.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors ${
                active
                  ? "bg-accent-soft text-accent"
                  : "text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
              }`}
            >
              <item.icon size={18} strokeWidth={2} className="shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex w-full items-center justify-center gap-2 rounded-md px-2.5 py-2 text-sm text-text-secondary transition-colors hover:bg-panel-elevated hover:text-text-primary"
        >
          {collapsed ? (
            <ChevronsRight size={18} strokeWidth={2} />
          ) : (
            <>
              <ChevronsLeft size={18} strokeWidth={2} />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </motion.aside>
  );
}

export function MobileNavDrawer({
  open,
  onClose,
  operatorName,
  operatorEmail,
  operatorInitials,
  isMasterAdmin,
  driverAccounts,
}: {
  open: boolean;
  onClose: () => void;
} & SidebarIdentityProps) {
  const pathname = usePathname();

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/60"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: -260 }}
            animate={{ x: 0 }}
            exit={{ x: -260 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative flex h-full w-72 flex-col border-r border-border bg-panel"
          >
            <div className="flex items-start justify-between gap-2 border-b border-border px-3 py-3.5">
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <BrandBlock collapsed={false} />
                <AccountSwitcher
                  operatorName={operatorName}
                  operatorEmail={operatorEmail}
                  operatorInitials={operatorInitials}
                  isMasterAdmin={isMasterAdmin}
                  driverAccounts={driverAccounts}
                />
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                aria-label="Close navigation"
              >
                <X size={18} />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto scroll-thin px-2 py-3">
              {navItems.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors ${
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                    }`}
                  >
                    <item.icon size={18} strokeWidth={2} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
