import type { Delivery, Depot } from "./types";

// Matches the shape of a raw row from `public.deliveries` (snake_case
// columns), whether it comes from a server-side Supabase query or a
// Realtime postgres_changes payload — both hand back the same row shape.
export interface DeliveryRow {
  id: string;
  reference: string;
  status: Delivery["status"];
  priority: Delivery["priority"];
  source: Delivery["source"] | null;
  customer: string;
  caller_phone: string | null;
  pickup_address: string | null;
  pickup_suburb: string | null;
  pickup_lat: number | string | null;
  pickup_lng: number | string | null;
  destination_address: string;
  suburb: string;
  state: string;
  lat: number | string;
  lng: number | string;
  driver_id: string | null;
  vehicle_id: string | null;
  distance_km: number | string | null;
  distance_to_pickup_km: number | string | null;
  eta_minutes: number | null;
  scheduled_window: string | null;
  requested_pickup_at: string | null;
  passenger_count: number | null;
  special_instructions: string | null;
  delay_reason: string | null;
}

export function mapDeliveryRow(d: DeliveryRow, depot: Depot): Delivery {
  return {
    id: d.id,
    reference: d.reference,
    status: d.status,
    priority: d.priority,
    source: d.source ?? "operator",
    origin: depot.name,
    customer: d.customer,
    callerPhone: d.caller_phone,
    pickupAddress: d.pickup_address ?? "",
    pickupSuburb: d.pickup_suburb ?? "",
    pickupLat: d.pickup_lat !== null ? Number(d.pickup_lat) : depot.lat,
    pickupLng: d.pickup_lng !== null ? Number(d.pickup_lng) : depot.lng,
    destination: d.destination_address,
    suburb: d.suburb,
    state: d.state,
    lat: Number(d.lat),
    lng: Number(d.lng),
    driverId: d.driver_id,
    vehicleId: d.vehicle_id,
    distanceKm: d.distance_km !== null ? Number(d.distance_km) : 0,
    distanceToPickupKm: d.distance_to_pickup_km !== null ? Number(d.distance_to_pickup_km) : null,
    etaMinutes: d.eta_minutes,
    scheduledWindow: d.scheduled_window ?? "",
    requestedPickupAt: d.requested_pickup_at,
    passengerCount: d.passenger_count ?? 1,
    specialInstructions: d.special_instructions,
    delayReason: d.delay_reason ?? undefined,
  };
}
