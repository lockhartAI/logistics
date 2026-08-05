"use client";

import { useMemo, useState } from "react";
import { Search, Car, AlertTriangle, Info, XCircle } from "lucide-react";
import { deliveryStatusMeta } from "@/lib/status";
import { inputClass } from "@/lib/ui-classes";
import type { StatusHistoryEntry, SystemEvent } from "@/lib/types";

type LogRow =
  | { kind: "status"; id: string; at: string; entry: StatusHistoryEntry }
  | { kind: "event"; id: string; at: string; entry: SystemEvent };

const severityIcon = {
  info: Info,
  warning: AlertTriangle,
  critical: XCircle,
} as const;

const severityColor = {
  info: "text-status-blue bg-status-blue-soft",
  warning: "text-status-orange bg-status-orange-soft",
  critical: "text-status-red bg-status-red-soft",
} as const;

interface SystemLogsViewProps {
  history: StatusHistoryEntry[];
  events: SystemEvent[];
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function SystemLogsView({ history, events }: SystemLogsViewProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "status" | "event">("all");

  const rows: LogRow[] = useMemo(() => {
    const statusRows: LogRow[] = history.map((h) => ({
      kind: "status",
      id: `status-${h.id}`,
      at: h.changedAt,
      entry: h,
    }));
    const eventRows: LogRow[] = events.map((e) => ({
      kind: "event",
      id: `event-${e.id}`,
      at: e.createdAt,
      entry: e,
    }));
    return [...statusRows, ...eventRows].sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()
    );
  }, [history, events]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter !== "all" && row.kind !== filter) return false;
      if (!term) return true;
      if (row.kind === "status") {
        return (
          row.entry.deliveryReference.toLowerCase().includes(term) ||
          (row.entry.note ?? "").toLowerCase().includes(term)
        );
      }
      return (
        row.entry.message.toLowerCase().includes(term) ||
        row.entry.eventType.toLowerCase().includes(term) ||
        (row.entry.driverName ?? "").toLowerCase().includes(term) ||
        (row.entry.deliveryReference ?? "").toLowerCase().includes(term)
      );
    });
  }, [rows, search, filter]);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-app p-3 md:p-4">
      <div className="shrink-0">
        <h1 className="text-lg font-semibold text-text-primary">System Logs</h1>
        <p className="text-sm text-text-secondary">
          Booking status history, driver activity and system events.
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search logs…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <div className="flex gap-1">
          {(
            [
              { key: "all", label: "All" },
              { key: "status", label: "Status Changes" },
              { key: "event", label: "System Events" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.key
                  ? "bg-accent-soft text-accent"
                  : "border border-border text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin rounded-lg border border-border bg-panel shadow-sm">
        <ul className="divide-y divide-border">
          {filtered.map((row) => (
            <li key={row.id} className="flex items-start gap-3 px-4 py-3">
              {row.kind === "status" ? (
                <>
                  <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${deliveryStatusMeta[row.entry.status].bg} ${deliveryStatusMeta[row.entry.status].color}`}>
                    <Car size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-text-primary">
                      <span className="font-mono text-xs text-text-secondary">{row.entry.deliveryReference}</span>{" "}
                      status changed to{" "}
                      <span className={deliveryStatusMeta[row.entry.status].color}>
                        {deliveryStatusMeta[row.entry.status].label}
                      </span>
                    </p>
                    {row.entry.note && (
                      <p className="mt-0.5 text-xs text-text-secondary">{row.entry.note}</p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {(() => {
                    const Icon = severityIcon[row.entry.severity];
                    return (
                      <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${severityColor[row.entry.severity]}`}>
                        <Icon size={14} />
                      </div>
                    );
                  })()}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-text-primary">{row.entry.message}</p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {row.entry.eventType}
                      {row.entry.driverName && ` · ${row.entry.driverName}`}
                      {row.entry.deliveryReference && ` · ${row.entry.deliveryReference}`}
                    </p>
                  </div>
                </>
              )}
              <span className="shrink-0 whitespace-nowrap text-xs text-text-muted">
                {formatTime(row.at)}
              </span>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-text-muted">No log entries match.</li>
          )}
        </ul>
      </div>
    </main>
  );
}
