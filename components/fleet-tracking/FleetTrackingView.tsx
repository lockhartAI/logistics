"use client";

import { useState } from "react";
import { MapPanel } from "@/components/MapPanel";
import { DeliveryStatusBadge } from "@/components/StatusBadge";
import type { DashboardData } from "@/lib/types";

export function FleetTrackingView({ depot, drivers, deliveries }: DashboardData) {
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);

  const activeJobs = deliveries.filter(
    (d) => d.status === "en-route" || d.status === "collected" || d.status === "assigned"
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-app p-3 md:p-4">
      <div className="shrink-0">
        <h1 className="text-lg font-semibold text-text-primary">Fleet Tracking</h1>
        <p className="text-sm text-text-secondary">
          All active taxis, routes, ETAs and booking statuses in real time.
        </p>
      </div>

      {activeJobs.length > 0 && (
        <div className="flex shrink-0 gap-2 overflow-x-auto scroll-thin pb-1">
          {activeJobs.map((job) => {
            const driver = drivers.find((d) => d.id === job.driverId);
            const isSelected = job.id === selectedDeliveryId;
            return (
              <button
                key={job.id}
                type="button"
                onClick={() => setSelectedDeliveryId(job.id === selectedDeliveryId ? null : job.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? "border-accent bg-accent-soft"
                    : "border-border bg-panel hover:bg-panel-elevated"
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-panel-elevated text-xs font-semibold text-text-primary">
                  {driver?.initials ?? "—"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-text-primary">
                    {driver?.name ?? "Unassigned"}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <DeliveryStatusBadge status={job.status} />
                    {job.etaMinutes !== null && (
                      <span className="text-[11px] text-text-muted">{job.etaMinutes} min</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="min-h-0 flex-1">
        <MapPanel
          depot={depot}
          drivers={drivers}
          deliveries={deliveries}
          selectedDeliveryId={selectedDeliveryId}
          onSelectDelivery={setSelectedDeliveryId}
        />
      </div>
    </main>
  );
}
