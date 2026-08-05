"use client";

import dynamic from "next/dynamic";
import type { Delivery, Depot, Driver } from "@/lib/types";
import type { NearestSuggestion } from "./LeafletDashboardMap";

const LeafletDashboardMap = dynamic(() => import("./LeafletDashboardMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-panel-inset text-sm text-text-muted">
      Loading map…
    </div>
  ),
});

interface MapPanelProps {
  depot: Depot;
  drivers: Driver[];
  deliveries: Delivery[];
  selectedDeliveryId: string | null;
  onSelectDelivery: (id: string | null) => void;
  nearestSuggestion?: NearestSuggestion | null;
  highlightedDriverId?: string | null;
  title?: string;
}

export function MapPanel({
  depot,
  drivers,
  deliveries,
  selectedDeliveryId,
  onSelectDelivery,
  nearestSuggestion,
  highlightedDriverId,
  title = "Live Taxi Map",
}: MapPanelProps) {
  return (
    <section className="relative flex h-full min-h-[320px] flex-col overflow-hidden rounded-lg border border-border bg-panel shadow-sm">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <span className="flex items-center gap-1.5 text-xs text-text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-status-green" />
          OpenStreetMap
        </span>
      </div>

      <div className="relative flex-1 min-h-0">
        <LeafletDashboardMap
          depot={depot}
          drivers={drivers}
          deliveries={deliveries}
          selectedDeliveryId={selectedDeliveryId}
          onSelectDelivery={onSelectDelivery}
          nearestSuggestion={nearestSuggestion}
          highlightedDriverId={highlightedDriverId}
        />
      </div>
    </section>
  );
}
