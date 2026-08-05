"use client";

import { useMemo, useState } from "react";
import { Phone, Fuel, Compass, Accessibility, AlertOctagon, Loader2 } from "lucide-react";
import { vehicleTypeLabel } from "@/lib/status";
import { DriverStatusBadge } from "@/components/StatusBadge";
import { CallButton } from "@/components/softphone/CallButton";
import type { Driver } from "@/lib/types";

function ClearEmergencyButton({ driverId }: { driverId: string }) {
  const [busy, setBusy] = useState(false);

  async function clear(e: React.MouseEvent) {
    e.stopPropagation();
    setBusy(true);
    try {
      await fetch("/api/admin/emergency/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={clear}
      disabled={busy}
      className="flex items-center gap-1 rounded-full bg-status-red px-2 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-red-600 disabled:opacity-60"
    >
      {busy ? <Loader2 size={10} className="animate-spin" /> : <AlertOctagon size={10} />}
      Clear SOS
    </button>
  );
}

type FleetFilter = "all" | "available" | "busy" | "offline";

const filters: { key: FleetFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "available", label: "Available" },
  { key: "busy", label: "Busy" },
  { key: "offline", label: "Offline" },
];

function matchesFilter(driver: Driver, filter: FleetFilter) {
  if (filter === "all") return true;
  if (filter === "available") return driver.status === "available";
  if (filter === "offline") return driver.status === "offline";
  return driver.status === "on-job" || driver.status === "on-break";
}

function fuelColor(pct: number) {
  if (pct <= 20) return "bg-status-red";
  if (pct <= 45) return "bg-status-orange";
  return "bg-status-green";
}

interface TaxiFleetPanelProps {
  drivers: Driver[];
  highlightedDriverId: string | null;
  onSelectDriver: (driverId: string) => void;
}

export function TaxiFleetPanel({ drivers, highlightedDriverId, onSelectDriver }: TaxiFleetPanelProps) {
  const [filter, setFilter] = useState<FleetFilter>("all");

  const filtered = useMemo(() => drivers.filter((d) => matchesFilter(d, filter)), [drivers, filter]);

  return (
    <section className="flex h-full min-h-0 flex-col rounded-lg border border-border bg-panel shadow-sm">
      <div className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Fleet Registry</h2>
          <span className="text-xs text-text-muted tabular-nums">{filtered.length} of {drivers.length}</span>
        </div>
        <div className="mt-2.5 flex gap-1 overflow-x-auto scroll-thin">
          {filters.map((f) => {
            const isActive = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-accent-soft text-accent"
                    : "text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      <ul className="flex-1 min-h-0 overflow-y-auto scroll-thin divide-y divide-border">
        {filtered.map((driver) => {
          const isHighlighted = driver.id === highlightedDriverId;
          return (
            <li key={driver.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelectDriver(driver.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectDriver(driver.id);
                  }
                }}
                className={`flex w-full cursor-pointer flex-col gap-2 px-4 py-3 text-left transition-colors ${
                  driver.emergency
                    ? "bg-status-red-soft ring-1 ring-inset ring-status-red"
                    : isHighlighted
                      ? "bg-panel-elevated ring-1 ring-inset ring-accent/50"
                      : "hover:bg-panel-inset"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-panel-elevated text-[11px] font-semibold text-text-primary">
                    {driver.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-text-primary">{driver.name}</p>
                      {driver.emergency ? (
                        <span className="flex shrink-0 items-center gap-1 rounded-full bg-status-red px-2 py-0.5 text-[10px] font-semibold text-white">
                          <AlertOctagon size={10} />
                          SOS
                        </span>
                      ) : (
                        <DriverStatusBadge status={driver.status} />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-text-muted">ID {driver.id.slice(0, 8).toUpperCase()}</p>
                  </div>
                </div>

                {driver.emergency && (
                  <div className="flex items-center justify-between gap-2 rounded-md bg-status-red/10 px-2.5 py-1.5">
                    <span className="text-[11px] font-medium text-status-red">Emergency alert active</span>
                    <ClearEmergencyButton driverId={driver.id} />
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span className="truncate">
                    {vehicleTypeLabel[driver.vehicleType]}
                    {driver.vehicleModel ? ` · ${driver.vehicleModel}` : ""}
                  </span>
                  {driver.wheelchairAccessible && (
                    <Accessibility size={13} className="shrink-0 text-status-blue" aria-label="Wheelchair accessible" />
                  )}
                </div>
                <p className="font-mono text-xs text-text-muted">{driver.vehicleRego}</p>
                <p className="truncate text-xs text-text-muted">{driver.location}</p>

                {driver.currentJobRef && (
                  <p className="truncate text-xs text-status-blue">Current booking: {driver.currentJobRef}</p>
                )}

                <div className="flex items-center justify-between gap-3 text-xs text-text-muted">
                  <span className="flex items-center gap-1">
                    <Compass size={11} />
                    {driver.heading !== null ? `${Math.round(driver.heading)}°` : "—"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Phone size={11} />
                    {driver.phone}
                    {driver.phone && <CallButton phoneNumber={driver.phone} label={driver.name} />}
                  </span>
                </div>

                {driver.fuelLevelPct !== null && (
                  <div className="flex items-center gap-2">
                    <Fuel size={12} className="shrink-0 text-text-muted" />
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-inset">
                      <div
                        className={`h-full rounded-full ${fuelColor(driver.fuelLevelPct)}`}
                        style={{ width: `${driver.fuelLevelPct}%` }}
                      />
                    </div>
                    <span className="w-8 shrink-0 text-right text-xs tabular-nums text-text-muted">
                      {driver.fuelLevelPct}%
                    </span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-text-muted">No drivers match this filter.</li>
        )}
      </ul>
    </section>
  );
}
