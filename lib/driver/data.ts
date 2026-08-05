import type { SupabaseClient } from "@supabase/supabase-js";
import { mapDeliveryRowToJob } from "./mappers";
import type { DriverJob, DriverOffer, DriverProfile } from "../types";

const ACTIVE_JOB_STATUSES = ["assigned", "en-route", "collected"] as const;

interface VehicleEmbed {
  rego: string;
  model: string | null;
}

// Every function here takes the caller's session-bound Supabase client
// (see lib/supabase/server.ts) rather than the old anon/publishable-key
// client — RLS now default-denies every operational table to anon and
// scopes a driver session to their own rows (see
// supabase/migrations/0009_rbac_policies.sql), so these reads only ever
// return what the signed-in driver is actually allowed to see.
export async function getDriverProfile(supabase: SupabaseClient, driverId: string): Promise<DriverProfile | null> {
  const { data, error } = await supabase
    .from("drivers")
    .select("*, vehicles(rego, model)")
    .eq("id", driverId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const vehicleEmbed = data.vehicles as VehicleEmbed | VehicleEmbed[] | null;
  const vehicle = Array.isArray(vehicleEmbed) ? vehicleEmbed[0] : vehicleEmbed;

  return {
    id: data.id,
    name: data.name,
    initials: data.initials,
    phone: data.phone,
    status: data.status,
    lat: data.lat !== null ? Number(data.lat) : null,
    lng: data.lng !== null ? Number(data.lng) : null,
    heading: data.heading !== null ? Number(data.heading) : null,
    speed: data.speed !== null ? Number(data.speed) : null,
    lastSeenAt: data.last_seen_at,
    locationUpdatedAt: data.location_updated_at,
    vehicleModel: vehicle?.model ?? null,
    vehicleRego: vehicle?.rego ?? null,
    emergency: data.emergency === true,
  };
}

export async function getDriverActiveJob(supabase: SupabaseClient, driverId: string): Promise<DriverJob | null> {
  const { data, error } = await supabase
    .from("deliveries")
    .select("*")
    .eq("driver_id", driverId)
    .in("status", ACTIVE_JOB_STATUSES)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data ? mapDeliveryRowToJob(data) : null;
}

export async function getPendingOfferForDriver(supabase: SupabaseClient, driverId: string): Promise<DriverOffer | null> {
  const { data, error } = await supabase
    .from("booking_driver_offers")
    .select("id, delivery_id, distance_km, deliveries(*)")
    .eq("driver_id", driverId)
    .eq("status", "calling")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const deliveryEmbed = data.deliveries as Record<string, unknown> | Record<string, unknown>[] | null;
  const delivery = Array.isArray(deliveryEmbed) ? deliveryEmbed[0] : deliveryEmbed;
  if (!delivery) return null;

  return {
    id: data.id,
    deliveryId: data.delivery_id,
    distanceKm: data.distance_km !== null ? Number(data.distance_km) : null,
    job: mapDeliveryRowToJob(delivery),
  };
}
