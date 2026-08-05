"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { MapPin, Phone, Navigation, CheckCircle2, Loader2, AlertCircle, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { haversineKm } from "@/lib/geo";
import { priorityMeta } from "@/lib/status";
import { DeliveryStatusBadge } from "@/components/StatusBadge";
import { CallButton } from "@/components/softphone/CallButton";
import type { Delivery, DeliveryStatus, Driver } from "@/lib/types";

export interface NearestSuggestion {
  bookingId: string;
  driverId: string;
  distanceKm: number;
}

const tabs: { key: DeliveryStatus | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "incoming", label: "Incoming" },
  { key: "searching", label: "Searching" },
  { key: "assigned", label: "Assigned" },
  { key: "en-route", label: "En Route" },
  { key: "collected", label: "Collected" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

function formatTime(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

interface BookingQueuePanelProps {
  bookings: Delivery[];
  drivers: Driver[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  suggestion: NearestSuggestion | null;
  onSuggest: (suggestion: NearestSuggestion | null) => void;
  onDispatched: (bookingId: string, driverId: string, vehicleId: string | null) => void;
}

export function BookingQueuePanel({
  bookings,
  drivers,
  selectedId,
  onSelect,
  suggestion,
  onSuggest,
  onDispatched,
}: BookingQueuePanelProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DeliveryStatus | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(
    () => (activeTab === "all" ? bookings : bookings.filter((b) => b.status === activeTab)),
    [bookings, activeTab]
  );

  function findNearest(booking: Delivery) {
    const available = drivers.filter((d) => d.status === "available" && d.lat !== null && d.lng !== null);
    if (available.length === 0) {
      setError("No available drivers to suggest.");
      return;
    }
    let nearest = available[0];
    let nearestDist = haversineKm({ lat: booking.pickupLat, lng: booking.pickupLng }, { lat: nearest.lat!, lng: nearest.lng! });
    for (const d of available.slice(1)) {
      const dist = haversineKm({ lat: booking.pickupLat, lng: booking.pickupLng }, { lat: d.lat!, lng: d.lng! });
      if (dist < nearestDist) {
        nearest = d;
        nearestDist = dist;
      }
    }
    setError(null);
    onSuggest({ bookingId: booking.id, driverId: nearest.id, distanceKm: Math.round(nearestDist * 10) / 10 });
  }

  async function confirmDispatch(booking: Delivery) {
    if (!suggestion || suggestion.bookingId !== booking.id) return;
    setBusyId(booking.id);
    setError(null);
    const supabase = createClient();

    try {
      const { data: vehicle } = await supabase
        .from("vehicles")
        .select("id")
        .eq("driver_id", suggestion.driverId)
        .maybeSingle();

      const { error: updateError } = await supabase
        .from("deliveries")
        .update({ driver_id: suggestion.driverId, vehicle_id: vehicle?.id ?? null, status: "assigned" })
        .eq("id", booking.id);
      if (updateError) throw updateError;

      await supabase.from("delivery_status_history").insert({
        delivery_id: booking.id,
        status: "assigned",
        note: `Dispatched — nearest driver ${suggestion.distanceKm} km from pickup`,
      });
      await supabase.from("drivers").update({ status: "on-job" }).eq("id", suggestion.driverId);

      const driverName = drivers.find((d) => d.id === suggestion.driverId)?.name ?? "a driver";
      await supabase.from("system_events").insert({
        event_type: "booking_assigned",
        severity: "info",
        message: `${booking.reference} dispatched to ${driverName} from the operator dashboard`,
        driver_id: suggestion.driverId,
        delivery_id: booking.id,
      });

      onDispatched(booking.id, suggestion.driverId, vehicle?.id ?? null);
      onSuggest(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm dispatch.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col rounded-lg border border-border bg-panel shadow-sm">
      <div className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Booking Queue</h2>
          <span className="text-xs text-text-muted tabular-nums">{filtered.length} bookings</span>
        </div>
        <div className="mt-2.5 flex gap-1 overflow-x-auto scroll-thin">
          {tabs.map((tab) => {
            const count = tab.key === "all" ? bookings.length : bookings.filter((b) => b.status === tab.key).length;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-accent-soft text-accent"
                    : "text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                }`}
              >
                {tab.label}
                <span className="ml-1.5 tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-border bg-status-red-soft px-4 py-2 text-xs text-status-red">
          <AlertCircle size={12} />
          {error}
        </div>
      )}

      <ul className="flex-1 min-h-0 overflow-y-auto scroll-thin divide-y divide-border">
        {filtered.map((booking, i) => {
          const isSelected = selectedId === booking.id;
          const isIncomingCall = booking.status === "incoming" && booking.source === "phone";
          const driver = drivers.find((d) => d.id === booking.driverId);
          const canDispatch = booking.driverId === null && (booking.status === "incoming" || booking.status === "searching");
          const activeSuggestion = suggestion?.bookingId === booking.id ? suggestion : null;
          const suggestedDriver = activeSuggestion ? drivers.find((d) => d.id === activeSuggestion.driverId) : null;

          return (
            <motion.li
              key={booking.id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15, delay: Math.min(i, 8) * 0.02 }}
              className={isIncomingCall ? "relative" : undefined}
            >
              {isIncomingCall && <span className="absolute left-0 top-0 h-full w-0.5 bg-accent" />}
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelect(booking.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(booking.id);
                  }
                }}
                className={`flex w-full cursor-pointer flex-col gap-2 px-4 py-3 text-left transition-colors ${
                  isSelected ? "bg-panel-elevated" : isIncomingCall ? "bg-accent-soft/40 hover:bg-accent-soft/60" : "hover:bg-panel-inset"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-text-secondary">{booking.reference}</span>
                  <div className="flex items-center gap-1.5">
                    {isIncomingCall && (
                      <span
                        className="attn-pulse flex items-center gap-1 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-on-accent"
                        style={{ "--pulse-color": "var(--color-accent-soft)" } as React.CSSProperties}
                      >
                        <Phone size={9} /> Live Call
                      </span>
                    )}
                    <DeliveryStatusBadge status={booking.status} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                    {booking.customer}
                    {booking.callerPhone && (
                      <span className="ml-1.5 font-normal text-text-muted">{booking.callerPhone}</span>
                    )}
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {booking.callerPhone && <CallButton phoneNumber={booking.callerPhone} label={booking.customer} />}
                    {priorityMeta[booking.priority].label !== "Standard" && (
                      <span className={`shrink-0 text-xs font-medium ${priorityMeta[booking.priority].color}`}>
                        {priorityMeta[booking.priority].label}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1 text-xs text-text-secondary">
                  <p className="flex items-center gap-1.5">
                    <MapPin size={11} className="shrink-0 text-status-green" />
                    <span className="truncate">{booking.pickupAddress}, {booking.pickupSuburb}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin size={11} className="shrink-0 text-status-red" />
                    <span className="truncate">{booking.destination}, {booking.suburb}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                  <span>{formatTime(booking.requestedPickupAt) ?? booking.scheduledWindow}</span>
                  <span className="flex items-center gap-1">
                    <Users size={11} /> {booking.passengerCount}
                  </span>
                  {driver && (
                    <span className="flex items-center gap-1 text-status-blue">
                      {driver.name}
                      {driver.phone && <CallButton phoneNumber={driver.phone} label={driver.name} />}
                    </span>
                  )}
                  {booking.etaMinutes !== null && booking.status !== "completed" && booking.status !== "cancelled" && (
                    <span>{booking.etaMinutes} min ETA</span>
                  )}
                </div>

                {booking.specialInstructions && (
                  <p className="rounded border border-border bg-panel-inset px-2 py-1 text-[11px] text-text-secondary">
                    {booking.specialInstructions}
                  </p>
                )}
              </div>

              {isSelected && canDispatch && (
                <div className="border-t border-border bg-panel-inset px-4 py-2.5">
                  {activeSuggestion && suggestedDriver ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-text-secondary">
                        Nearest: <span className="text-text-primary">{suggestedDriver.name}</span>{" "}
                        <span className="text-text-muted">({activeSuggestion.distanceKm} km away)</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => confirmDispatch(booking)}
                        disabled={busyId === booking.id}
                        style={{ "--pulse-color": "var(--color-accent-soft)" } as React.CSSProperties}
                        className="attn-pulse flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-on-accent transition-transform hover:scale-[1.03] hover:bg-accent-hover active:scale-95 disabled:opacity-60"
                      >
                        {busyId === booking.id ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                        Confirm dispatch
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => findNearest(booking)}
                      style={{ "--pulse-color": "var(--color-accent-soft)" } as React.CSSProperties}
                      className="attn-pulse flex items-center gap-1.5 rounded-md border border-accent/40 bg-panel px-2.5 py-1.5 text-xs font-medium text-accent transition-transform hover:scale-[1.03] hover:bg-panel-elevated active:scale-95"
                    >
                      <Navigation size={12} />
                      Find nearest driver
                    </button>
                  )}
                </div>
              )}
            </motion.li>
          );
        })}
        {filtered.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-text-muted">No bookings in this queue.</li>
        )}
      </ul>
    </section>
  );
}
