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
  ChevronsLeft,
  ChevronsRight,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export const navItems = [
  { label: "Live Dispatch", href: "/dispatch", icon: Radio },
  { label: "Fleet Tracking", href: "/fleet-tracking", icon: MapIcon },
  { label: "Booking Queue", href: "/booking-queue", icon: ClipboardList },
  { label: "System Logs", href: "/logs", icon: ScrollText },
  { label: "Fleet Registry", href: "/fleet-registry", icon: Car },
  { label: "System Settings", href: "/settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({
  collapsed,
  onToggle,
  className = "",
}: {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const pathname = usePathname();

  return (
    <motion.aside
      animate={{ width: collapsed ? 72 : 224 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className={`hidden md:flex flex-col shrink-0 border-r border-border bg-panel ${className}`}
    >
      <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
          <Car size={18} strokeWidth={2.2} />
        </div>
        {!collapsed && (
          <span className="truncate text-sm font-semibold tracking-tight text-text-primary">
            Harbour City Cabs
          </span>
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
}: {
  open: boolean;
  onClose: () => void;
}) {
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
            className="relative flex h-full w-64 flex-col border-r border-border bg-panel"
          >
            <div className="flex h-14 items-center justify-between gap-2.5 border-b border-border px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
                  <Car size={18} strokeWidth={2.2} />
                </div>
                <span className="truncate text-sm font-semibold tracking-tight text-text-primary">
                  Harbour City Cabs
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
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
