"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Eye, Loader2, Car } from "lucide-react";
import type { DriverAccountSummary } from "@/components/AccountSwitcher";
import { inputClass } from "@/lib/ui-classes";

interface DriverImpersonationPanelProps {
  driverAccounts: DriverAccountSummary[];
}

// Inline (always-expanded) version of the same "view as driver" flow the
// sidebar's AccountSwitcher dropdown offers — duplicated rather than shared
// because the layouts differ enough (dropdown vs. full page section) that
// sharing state would add more coupling than it'd save. Both call the same
// server-verified /api/admin/impersonate/start route, so the security
// behaviour (master-admin check, audit log) is identical either way.
export function DriverImpersonationPanel({ driverAccounts }: DriverImpersonationPanelProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return driverAccounts;
    return driverAccounts.filter(
      (d) => d.name.toLowerCase().includes(term) || (d.phone ?? "").toLowerCase().includes(term)
    );
  }, [driverAccounts, search]);

  async function viewAsDriver(driverId: string) {
    setStartingId(driverId);
    setError(null);
    try {
      const res = await fetch("/api/admin/impersonate/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Couldn't start viewing this driver.");
        setStartingId(null);
        return;
      }
      router.push(`/driver?impersonate=${driverId}`);
    } catch {
      setError("Network error — try again.");
      setStartingId(null);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-panel">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">View as driver</h2>
        <p className="mt-0.5 text-xs text-text-secondary">
          Temporarily view the app as a driver — read-only, logged, and reversible with one click.
        </p>
      </div>

      <div className="border-b border-border p-3">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search drivers by name or phone…"
            className={`${inputClass} pl-9`}
          />
        </div>
      </div>

      {error && <p className="border-b border-border px-4 py-2 text-xs text-status-red">{error}</p>}

      <ul className="max-h-80 divide-y divide-border overflow-y-auto scroll-thin">
        {filtered.map((driver) => (
          <li key={driver.id}>
            <button
              type="button"
              disabled={startingId !== null}
              onClick={() => viewAsDriver(driver.id)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-panel-inset disabled:opacity-60"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-panel-elevated text-xs font-semibold text-text-primary">
                {driver.initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-text-primary">{driver.name}</p>
                <p className="truncate text-xs capitalize text-text-muted">
                  {driver.status.replace("-", " ")}
                  {driver.phone && ` · ${driver.phone}`}
                </p>
              </div>
              {startingId === driver.id ? (
                <Loader2 size={15} className="shrink-0 animate-spin text-text-muted" />
              ) : (
                <span className="flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-text-secondary">
                  <Eye size={12} />
                  View as
                </span>
              )}
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="flex flex-col items-center gap-1.5 px-4 py-8 text-center text-sm text-text-muted">
            <Car size={18} />
            No drivers match.
          </li>
        )}
      </ul>
    </div>
  );
}
