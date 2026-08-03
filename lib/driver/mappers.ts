import type { DriverJob } from "../types";

// Shared by lib/driver/data.ts (server-side SSR fetch) and
// components/driver/DriverConsole.tsx (client-side Realtime payloads) so
// both read the same raw `deliveries` row shape identically.
export function mapDeliveryRowToJob(d: Record<string, unknown>): DriverJob {
  return {
    id: d.id as string,
    reference: d.reference as string,
    status: d.status as DriverJob["status"],
    customer: d.customer as string,
    callerPhone: d.caller_phone as string | null,
    pickupAddress: (d.pickup_address as string | null) ?? "",
    pickupSuburb: (d.pickup_suburb as string | null) ?? "",
    pickupLat: Number(d.pickup_lat),
    pickupLng: Number(d.pickup_lng),
    destination: d.destination_address as string,
    suburb: d.suburb as string,
    lat: Number(d.lat),
    lng: Number(d.lng),
    passengerCount: (d.passenger_count as number | null) ?? 1,
    specialInstructions: d.special_instructions as string | null,
    distanceKm: d.distance_km !== null ? Number(d.distance_km) : 0,
    distanceToPickupKm: d.distance_to_pickup_km !== null ? Number(d.distance_to_pickup_km) : null,
  };
}
