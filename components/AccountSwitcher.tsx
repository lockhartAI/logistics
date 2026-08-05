"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search, Eye, Loader2, ShieldCheck, Car } from "lucide-react";

export interface DriverAccountSummary {
  id: string;
  name: string;
  initials: string;
  status: string;
  phone: string | null;
}

interface AccountSwitcherProps {
  operatorName: string;
  operatorEmail: string;
  operatorInitials: string;
  isMasterAdmin: boolean;
  driverAccounts?: DriverAccountSummary[];
}

export function AccountSwitcher({
  operatorName,
  operatorEmail,
  operatorInitials,
  isMasterAdmin,
  driverAccounts = [],
}: AccountSwitcherProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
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
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-panel-inset px-2.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-panel-elevated"
      >
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
          {operatorInitials}
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-status-green ring-2 ring-panel-inset" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold leading-tight text-text-primary">{operatorName}</p>
          <p className="truncate text-[11px] leading-tight text-text-muted">
            {isMasterAdmin ? "Master Admin" : "Agent"} · Online
          </p>
        </div>
        <ChevronDown size={14} className={`shrink-0 text-text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-lg border border-border bg-panel-elevated shadow-xl">
            <div className="border-b border-border px-3.5 py-3">
              <p className="truncate text-sm font-medium text-text-primary">{operatorName}</p>
              <p className="truncate text-xs text-text-muted">{operatorEmail}</p>
              {isMasterAdmin && (
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                  <ShieldCheck size={10} />
                  Master Admin
                </span>
              )}
            </div>

            {isMasterAdmin && (
              <div className="flex flex-col">
                <div className="border-b border-border px-3.5 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    View as driver
                  </p>
                </div>
                <div className="relative border-b border-border px-3 py-2">
                  <Search size={13} className="pointer-events-none absolute left-5.5 top-1/2 -translate-y-1/2 text-text-muted" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search drivers…"
                    className="w-full rounded-md border border-border bg-panel-inset py-1.5 pl-7 pr-2 text-xs text-text-primary placeholder:text-text-muted focus:border-border-strong focus:outline-none focus:ring-1 focus:ring-accent/40"
                  />
                </div>
                {error && <p className="px-3.5 py-1.5 text-xs text-status-red">{error}</p>}
                <ul className="max-h-56 overflow-y-auto scroll-thin">
                  {filtered.map((driver) => (
                    <li key={driver.id}>
                      <button
                        type="button"
                        disabled={startingId !== null}
                        onClick={() => viewAsDriver(driver.id)}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-panel disabled:opacity-60"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-panel-inset text-[10px] font-semibold text-text-primary">
                          {driver.initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-text-primary">{driver.name}</p>
                          <p className="truncate text-[10px] capitalize text-text-muted">{driver.status.replace("-", " ")}</p>
                        </div>
                        {startingId === driver.id ? (
                          <Loader2 size={13} className="shrink-0 animate-spin text-text-muted" />
                        ) : (
                          <Eye size={13} className="shrink-0 text-text-muted" />
                        )}
                      </button>
                    </li>
                  ))}
                  {filtered.length === 0 && (
                    <li className="flex flex-col items-center gap-1.5 px-3.5 py-6 text-center text-xs text-text-muted">
                      <Car size={16} />
                      No drivers match.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
