"use client";

import { useEffect, useState } from "react";
import { MetricsRow } from "@/components/MetricsRow";
import { BookingQueuePanel, type NearestSuggestion } from "@/components/dispatch/BookingQueuePanel";
import { MapPanel } from "@/components/MapPanel";
import { TaxiFleetPanel } from "@/components/dispatch/TaxiFleetPanel";
import { createClient } from "@/lib/supabase/client";
import { mapDeliveryRow, type DeliveryRow } from "@/lib/mappers";
import type { DashboardData, DriverStatus } from "@/lib/types";

export function DashboardShell({ depot, drivers: initialDrivers, deliveries: initialDeliveries }: DashboardData) {
  const [drivers, setDrivers] = useState(initialDrivers);
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(deliveries[0]?.id ?? null);
  const [highlightedDriverId, setHighlightedDriverId] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<NearestSuggestion | null>(null);

  // Phone bookings and driver-offer calls are created server-side by the
  // Twilio webhooks (app/api/voice/**), not by this browser session, so
  // they need Realtime to appear without a manual refresh — everything
  // else in this component already works purely from local state.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("dispatch-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "deliveries" },
        (payload) => {
          const delivery = mapDeliveryRow(payload.new as DeliveryRow, depot);
          setDeliveries((prev) => (prev.some((d) => d.id === delivery.id) ? prev : [delivery, ...prev]));
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "deliveries" },
        (payload) => {
          const delivery = mapDeliveryRow(payload.new as DeliveryRow, depot);
          setDeliveries((prev) => prev.map((d) => (d.id === delivery.id ? delivery : d)));
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "drivers" },
        (payload) => {
          const row = payload.new as {
            id: string;
            status: DriverStatus;
            lat: number | string | null;
            lng: number | string | null;
            heading: number | string | null;
            location_label: string | null;
          };
          setDrivers((prev) =>
            prev.map((d) =>
              d.id === row.id
                ? {
                    ...d,
                    status: row.status,
                    lat: row.lat !== null ? Number(row.lat) : null,
                    lng: row.lng !== null ? Number(row.lng) : null,
                    heading: row.heading !== null ? Number(row.heading) : null,
                    location: row.location_label ?? d.location,
                  }
                : d
            )
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "booking_driver_offers" },
        (payload) => {
          const row = payload.new as {
            delivery_id: string;
            driver_id: string;
            distance_km: number | string | null;
            status: string;
          };
          if (row.status === "calling") {
            setSuggestion({
              bookingId: row.delivery_id,
              driverId: row.driver_id,
              distanceKm: row.distance_km !== null ? Number(row.distance_km) : 0,
            });
            setSelectedDeliveryId((prev) => prev ?? row.delivery_id);
          } else {
            setSuggestion((prev) => (prev?.bookingId === row.delivery_id ? null : prev));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedDelivery = deliveries.find((d) => d.id === selectedDeliveryId) ?? null;
  const mapHighlightedDriverId = highlightedDriverId ?? selectedDelivery?.driverId ?? null;

  function handleSelectBooking(id: string | null) {
    setSelectedDeliveryId(id);
    setHighlightedDriverId(null);
    if (!id || suggestion?.bookingId !== id) setSuggestion(null);
  }

  function handleSelectDriver(driverId: string) {
    setHighlightedDriverId(driverId);
    const driverJob = deliveries.find(
      (d) => d.driverId === driverId && (d.status === "assigned" || d.status === "en-route" || d.status === "collected")
    );
    setSelectedDeliveryId(driverJob?.id ?? null);
  }

  function handleDispatched(bookingId: string, driverId: string, vehicleId: string | null) {
    setDeliveries((prev) =>
      prev.map((d) => (d.id === bookingId ? { ...d, driverId, vehicleId, status: "assigned" } : d))
    );
    setDrivers((prev) => prev.map((d) => (d.id === driverId ? { ...d, status: "on-job" as DriverStatus } : d)));
  }

  return (
    <>
      <MetricsRow drivers={drivers} deliveries={deliveries} />

      <main className="min-h-0 flex-1 overflow-y-auto scroll-thin bg-app p-3 md:overflow-hidden md:p-4">
        <div className="grid h-full min-h-[1400px] grid-cols-1 gap-3 md:min-h-0 md:grid-cols-2 md:gap-4 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,300px)]">
          <div className="order-1 min-h-[420px] md:order-2 md:min-h-0 md:h-full xl:order-1">
            <BookingQueuePanel
              bookings={deliveries}
              drivers={drivers}
              selectedId={selectedDeliveryId}
              onSelect={handleSelectBooking}
              suggestion={suggestion}
              onSuggest={setSuggestion}
              onDispatched={handleDispatched}
            />
          </div>
          <div className="order-2 min-h-[480px] md:order-1 md:col-span-2 md:min-h-[420px] md:h-full xl:order-2 xl:col-span-1">
            <MapPanel
              depot={depot}
              drivers={drivers}
              deliveries={deliveries}
              selectedDeliveryId={selectedDeliveryId}
              onSelectDelivery={handleSelectBooking}
              nearestSuggestion={suggestion}
              highlightedDriverId={mapHighlightedDriverId}
            />
          </div>
          <div className="order-3 min-h-[420px] md:min-h-0 md:h-full xl:order-3">
            <TaxiFleetPanel
              drivers={drivers}
              highlightedDriverId={mapHighlightedDriverId}
              onSelectDriver={handleSelectDriver}
            />
          </div>
        </div>
      </main>
    </>
  );
}
