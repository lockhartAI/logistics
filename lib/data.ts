import type { SupabaseClient } from "@supabase/supabase-js";
import { mapDeliveryRow } from "./mappers";
import type {
  DashboardData,
  Delivery,
  Depot,
  Driver,
  EventSeverity,
  FleetRegistryData,
  StatusHistoryEntry,
  SystemEvent,
  VehicleOperationalStatus,
  VehicleType,
} from "./types";

interface VehicleEmbed {
  rego: string;
  type: VehicleType;
  model: string | null;
  fuel_level_pct: number | null;
  wheelchair_accessible: boolean | null;
}

// Every function here takes the caller's session-bound Supabase client
// (see lib/supabase/server.ts) rather than the old anon/publishable-key
// client — RLS now default-denies every operational table to anon, and
// only returns full data for an authenticated 'agent' session (see
// supabase/migrations/0009_rbac_policies.sql). These are only ever called
// from (dashboard) pages, which the layout above them already restricts to
// agent sessions.
export async function getDashboardData(supabase: SupabaseClient): Promise<DashboardData> {
  const [depotRes, driverRes, deliveryRes] = await Promise.all([
    supabase.from("depots").select("*").order("created_at", { ascending: true }).limit(1),
    supabase.from("drivers").select("*, vehicles(rego, type, model, fuel_level_pct, wheelchair_accessible)").order("name"),
    supabase.from("deliveries").select("*").order("reference", { ascending: false }),
  ]);

  if (depotRes.error) throw depotRes.error;
  if (driverRes.error) throw driverRes.error;
  if (deliveryRes.error) throw deliveryRes.error;

  const depotRow = depotRes.data?.[0];
  if (!depotRow) {
    throw new Error("No depot configured — run scripts/seed.mjs");
  }

  const depot: Depot = {
    id: depotRow.id,
    name: depotRow.name,
    address: depotRow.address,
    suburb: depotRow.suburb,
    state: depotRow.state,
    postcode: depotRow.postcode,
    lat: Number(depotRow.lat),
    lng: Number(depotRow.lng),
  };

  const deliveries: Delivery[] = (deliveryRes.data ?? []).map((d) => mapDeliveryRow(d, depot));

  const drivers: Driver[] = (driverRes.data ?? []).map((dr) => {
    const activeJob = deliveries.find(
      (job) =>
        job.driverId === dr.id &&
        (job.status === "assigned" || job.status === "en-route" || job.status === "collected")
    );
    const vehicleEmbed = dr.vehicles as VehicleEmbed | VehicleEmbed[] | null;
    const vehicle = Array.isArray(vehicleEmbed) ? vehicleEmbed[0] : vehicleEmbed;

    return {
      id: dr.id,
      name: dr.name,
      initials: dr.initials,
      status: dr.status,
      vehicleType: vehicle?.type ?? "sedan",
      vehicleModel: vehicle?.model ?? null,
      vehicleRego: vehicle?.rego ?? "—",
      fuelLevelPct: vehicle?.fuel_level_pct ?? null,
      wheelchairAccessible: Boolean(vehicle?.wheelchair_accessible),
      location: dr.location_label ?? "",
      lat: dr.lat !== null ? Number(dr.lat) : null,
      lng: dr.lng !== null ? Number(dr.lng) : null,
      heading: dr.heading !== null ? Number(dr.heading) : null,
      capacityUsedPct: dr.capacity_used_pct,
      currentJobRef: activeJob?.reference ?? null,
      phone: dr.phone ?? "",
      rating: Number(dr.rating),
      emergency: dr.emergency === true,
      lastSeenAt: dr.last_seen_at ?? null,
      locationUpdatedAt: dr.location_updated_at ?? null,
    };
  });

  return { depot, drivers, deliveries };
}

export async function getFleetRegistryData(supabase: SupabaseClient): Promise<FleetRegistryData> {
  const [driversRes, vehiclesRes, depotsRes] = await Promise.all([
    supabase.from("drivers").select("*").order("name"),
    supabase.from("vehicles").select("*").order("rego"),
    supabase.from("depots").select("id, name, lat, lng").order("name"),
  ]);

  if (driversRes.error) throw driversRes.error;
  if (vehiclesRes.error) throw vehiclesRes.error;
  if (depotsRes.error) throw depotsRes.error;

  const vehicles = (vehiclesRes.data ?? []).map((v) => ({
    id: v.id as string,
    rego: v.rego as string,
    type: v.type as VehicleType,
    model: v.model as string | null,
    capacityKg: v.capacity_kg as number | null,
    passengerCapacity: v.passenger_capacity as number | null,
    wheelchairAccessible: Boolean(v.wheelchair_accessible),
    fuelLevelPct: Number(v.fuel_level_pct),
    status: v.status as VehicleOperationalStatus,
    driverId: v.driver_id as string | null,
  }));

  const drivers = (driversRes.data ?? []).map((d) => ({
    id: d.id as string,
    name: d.name as string,
    initials: d.initials as string,
    phone: d.phone as string | null,
    rating: Number(d.rating),
    status: d.status,
    locationLabel: d.location_label as string | null,
    lat: d.lat !== null ? Number(d.lat) : null,
    lng: d.lng !== null ? Number(d.lng) : null,
    heading: d.heading !== null ? Number(d.heading) : null,
    depotId: d.depot_id as string | null,
    vehicleId: vehicles.find((v) => v.driverId === d.id)?.id ?? null,
  }));

  const depots = (depotsRes.data ?? []).map((d) => ({
    id: d.id as string,
    name: d.name as string,
    lat: Number(d.lat),
    lng: Number(d.lng),
  }));

  return { drivers, vehicles, depots };
}

export async function getSystemLogs(supabase: SupabaseClient): Promise<{
  history: StatusHistoryEntry[];
  events: SystemEvent[];
}> {
  const [historyRes, eventsRes] = await Promise.all([
    supabase
      .from("delivery_status_history")
      .select("id, status, note, changed_at, deliveries(reference)")
      .order("changed_at", { ascending: false })
      .limit(200),
    supabase
      .from("system_events")
      .select("id, event_type, severity, message, created_at, drivers(name), deliveries(reference)")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (historyRes.error) throw historyRes.error;
  if (eventsRes.error) throw eventsRes.error;

  const history: StatusHistoryEntry[] = (historyRes.data ?? []).map((h) => {
    const deliveryEmbed = h.deliveries as { reference: string } | { reference: string }[] | null;
    const delivery = Array.isArray(deliveryEmbed) ? deliveryEmbed[0] : deliveryEmbed;
    return {
      id: h.id,
      deliveryReference: delivery?.reference ?? "—",
      status: h.status,
      note: h.note,
      changedAt: h.changed_at,
    };
  });

  const events: SystemEvent[] = (eventsRes.data ?? []).map((e) => {
    const driverEmbed = e.drivers as { name: string } | { name: string }[] | null;
    const driver = Array.isArray(driverEmbed) ? driverEmbed[0] : driverEmbed;
    const deliveryEmbed = e.deliveries as { reference: string } | { reference: string }[] | null;
    const delivery = Array.isArray(deliveryEmbed) ? deliveryEmbed[0] : deliveryEmbed;
    return {
      id: e.id,
      eventType: e.event_type,
      severity: e.severity as EventSeverity,
      message: e.message,
      driverName: driver?.name ?? null,
      deliveryReference: delivery?.reference ?? null,
      createdAt: e.created_at,
    };
  });

  return { history, events };
}
