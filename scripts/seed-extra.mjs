// Adds more taxi drivers/bookings plus system_events on top of the base
// seed (scripts/seed.mjs). Safe to re-run: skips rows that already exist
// (matched by unique rego / reference) and always re-inserts events.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set in .env.local");
  process.exit(1);
}

const SUBURBS = {
  CAMBRIDGE: { suburb: "Cambridge", state: "TAS", lat: -42.8386, lng: 147.4989 },
  HOBART_CBD: { suburb: "Hobart", state: "TAS", lat: -42.8821, lng: 147.3272 },
  ROSNY_PARK: { suburb: "Rosny Park", state: "TAS", lat: -42.8703, lng: 147.3661 },
  KINGSTON: { suburb: "Kingston", state: "TAS", lat: -42.9767, lng: 147.305 },
  GLENORCHY: { suburb: "Glenorchy", state: "TAS", lat: -42.8342, lng: 147.2716 },
};

const NEW_DRIVERS = [
  { name: "Harper Wills", initials: "HW", phone: "0412 330 887", rating: 4.7, status: "available", suburb: "CAMBRIDGE", heading: 0, vehicle: { rego: "NP-18-QF", type: "sedan", model: "Toyota Camry Hybrid", passengerCapacity: 4, wheelchair: false, fuel: 100 } },
  { name: "Dario Silva", initials: "DS", phone: "0433 771 205", rating: 4.9, status: "on-job", suburb: "ROSNY_PARK", heading: 95, vehicle: { rego: "OT-63-BJ", type: "maxi-van", model: "Toyota HiAce", passengerCapacity: 10, wheelchair: false, fuel: 60 } },
  { name: "Freya Callahan", initials: "FC", phone: "0401 226 943", rating: 4.6, status: "on-break", suburb: "GLENORCHY", heading: null, vehicle: { rego: "PS-91-LN", type: "sedan", model: "Toyota Corolla", passengerCapacity: 4, wheelchair: false, fuel: 85 } },
];

const NEW_BOOKINGS = [
  { reference: "BKG-4926", status: "incoming", priority: "standard", source: "online", customer: "Sophie Walker", callerPhone: "0412 990 221", pickup: { address: "40 Main Rd", area: "GLENORCHY" }, dest: { address: "88 Beach Rd", area: "KINGSTON" }, passengers: 1, instructions: null, window: "4:00 PM – 4:20 PM", driver: null, ageMin: 5 },
  { reference: "BKG-4920", status: "assigned", priority: "express", source: "phone", customer: "Ethan Wright", callerPhone: "0433 210 774", pickup: { address: "12 East Derwent Hwy", area: "ROSNY_PARK" }, dest: { address: "3 Argyle St", area: "HOBART_CBD" }, passengers: 2, instructions: null, window: "2:30 PM – 2:45 PM", driver: "Dario Silva", distanceToPickup: 2.1, eta: 6, ageMin: 22 },
  { reference: "BKG-4915", status: "en-route", priority: "standard", source: "operator", customer: "Mia Robinson", callerPhone: "0401 226 943", pickup: { address: "40 Macquarie St", area: "HOBART_CBD" }, dest: { address: "5 Channel Hwy", area: "KINGSTON" }, passengers: 1, instructions: null, window: "1:30 PM – 1:45 PM", driver: "Dario Silva", distanceToPickup: 3.4, eta: 9, ageMin: 48 },
  { reference: "BKG-4900", status: "completed", priority: "standard", source: "phone", customer: "Jack Campbell", callerPhone: "0412 330 887", pickup: { address: "20 Gellibrand Dr", area: "CAMBRIDGE" }, dest: { address: "22 Main Rd", area: "GLENORCHY" }, passengers: 1, instructions: null, window: "10:00 AM – 10:15 AM", driver: "Freya Callahan", ageMin: 200 },
];

const STATUS_FLOW = ["incoming", "searching", "assigned", "en-route", "collected", "completed"];

function historyForBooking(status, ageMin) {
  const now = Date.now();
  const startedAt = now - ageMin * 60_000;
  const steps =
    status === "completed"
      ? ["incoming", "assigned", "en-route", "collected", "completed"]
      : STATUS_FLOW.slice(0, STATUS_FLOW.indexOf(status) + 1);
  return steps.map((step, i) => ({
    status: step,
    changed_at: new Date(startedAt + (i * (now - startedAt)) / steps.length).toISOString(),
  }));
}

const EVENTS = [
  { event_type: "driver_check_in", severity: "info", message: "checked in for shift at the Cambridge base", driverName: "Liam Fitzgerald", ageMin: 260 },
  { event_type: "vehicle_maintenance", severity: "warning", message: "flagged for scheduled maintenance — brake inspection due", vehicleRego: "HR-09-VD", ageMin: 190 },
  { event_type: "route_optimized", severity: "info", message: "Route re-optimized to avoid Tasman Bridge congestion", deliveryRef: "BKG-4958", ageMin: 140 },
  { event_type: "trip_delay_reported", severity: "warning", message: "reported delay due to traffic congestion near the Tasman Bridge", driverName: "Jake Sorensen", deliveryRef: "BKG-4958", ageMin: 138 },
  { event_type: "booking_cancelled", severity: "warning", message: "Passenger cancelled booking BKG-4930 before pickup", deliveryRef: "BKG-4930", ageMin: 110 },
  { event_type: "fuel_warning", severity: "critical", message: "Vehicle fuel below 45% — refuel recommended before next fare", driverName: "Ngoc Tran", vehicleRego: "LP-63-WY", ageMin: 90 },
  { event_type: "new_driver_onboarded", severity: "info", message: "completed onboarding and is now available for dispatch", driverName: "Harper Wills", ageMin: 60 },
  { event_type: "system_sync", severity: "info", message: "Fleet telemetry sync completed — 13 taxis reporting", ageMin: 15 },
];

async function main() {
  const client = new Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    await client.query("begin");

    const depotRes = await client.query("select id from public.depots order by created_at asc limit 1");
    const depotId = depotRes.rows[0]?.id;
    if (!depotId) throw new Error("No base found — run scripts/seed.mjs first");

    const driverIdByName = new Map();
    const existingDrivers = await client.query("select id, name from public.drivers");
    for (const row of existingDrivers.rows) driverIdByName.set(row.name, row.id);

    for (let i = 0; i < NEW_DRIVERS.length; i++) {
      const d = NEW_DRIVERS[i];
      if (driverIdByName.has(d.name)) continue;

      const loc = SUBURBS[d.suburb];
      const driverRes = await client.query(
        `insert into public.drivers
           (depot_id, name, initials, phone, rating, status, location_label, lat, lng, heading, capacity_used_pct)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0)
         returning id`,
        [depotId, d.name, d.initials, d.phone, d.rating, d.status, `${loc.suburb}, ${loc.state}`, loc.lat, loc.lng, d.heading]
      );
      const driverId = driverRes.rows[0].id;
      driverIdByName.set(d.name, driverId);

      const existingVehicle = await client.query("select id from public.vehicles where rego = $1", [d.vehicle.rego]);
      if (existingVehicle.rows.length === 0) {
        await client.query(
          `insert into public.vehicles (driver_id, rego, type, model, passenger_capacity, wheelchair_accessible, fuel_level_pct)
           values ($1,$2,$3,$4,$5,$6,$7)`,
          [driverId, d.vehicle.rego, d.vehicle.type, d.vehicle.model, d.vehicle.passengerCapacity, d.vehicle.wheelchair, d.vehicle.fuel]
        );
      }
    }

    const vehicleIdByDriverId = new Map();
    const vehicleRows = await client.query("select id, driver_id, rego from public.vehicles");
    for (const row of vehicleRows.rows) {
      if (row.driver_id) vehicleIdByDriverId.set(row.driver_id, row.id);
    }

    let bookingsAdded = 0;
    for (const b of NEW_BOOKINGS) {
      const existing = await client.query("select id from public.deliveries where reference = $1", [b.reference]);
      if (existing.rows.length > 0) continue;

      const pickupLoc = SUBURBS[b.pickup.area];
      const destLoc = SUBURBS[b.dest.area];
      const driverId = b.driver ? driverIdByName.get(b.driver) ?? null : null;
      const vehicleId = driverId ? vehicleIdByDriverId.get(driverId) ?? null : null;
      const requestedPickupAt = new Date(Date.now() + 15 * 60_000).toISOString();

      const delRes = await client.query(
        `insert into public.deliveries
           (reference, status, priority, source, depot_id, driver_id, vehicle_id, customer, caller_phone,
            pickup_address, pickup_suburb, pickup_lat, pickup_lng,
            destination_address, suburb, state, lat, lng,
            distance_km, distance_to_pickup_km, eta_minutes, scheduled_window, requested_pickup_at,
            passenger_count, special_instructions)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
         returning id`,
        [
          b.reference,
          b.status,
          b.priority,
          b.source,
          depotId,
          driverId,
          vehicleId,
          b.customer,
          b.callerPhone,
          b.pickup.address,
          pickupLoc.suburb,
          pickupLoc.lat,
          pickupLoc.lng,
          b.dest.address,
          destLoc.suburb,
          destLoc.state,
          destLoc.lat,
          destLoc.lng,
          (Math.abs(destLoc.lat - pickupLoc.lat) + Math.abs(destLoc.lng - pickupLoc.lng)) * 90,
          b.distanceToPickup ?? null,
          b.eta ?? null,
          b.window,
          requestedPickupAt,
          b.passengers,
          b.instructions,
        ]
      );
      const bookingId = delRes.rows[0].id;
      bookingsAdded++;

      for (const h of historyForBooking(b.status, b.ageMin)) {
        await client.query(
          "insert into public.delivery_status_history (delivery_id, status, changed_at) values ($1,$2,$3)",
          [bookingId, h.status, h.changed_at]
        );
      }
    }

    const bookingIdByRef = new Map();
    const bookingRows = await client.query("select id, reference from public.deliveries");
    for (const row of bookingRows.rows) bookingIdByRef.set(row.reference, row.id);

    await client.query("delete from public.system_events");
    for (const e of EVENTS) {
      const driverId = e.driverName ? driverIdByName.get(e.driverName) ?? null : null;
      const bookingId = e.deliveryRef ? bookingIdByRef.get(e.deliveryRef) ?? null : null;
      const message = e.driverName ? `${e.driverName} ${e.message}` : e.vehicleRego ? `Vehicle ${e.vehicleRego} ${e.message}` : e.message;
      const createdAt = new Date(Date.now() - e.ageMin * 60_000).toISOString();

      await client.query(
        `insert into public.system_events (event_type, severity, message, driver_id, delivery_id, created_at)
         values ($1,$2,$3,$4,$5,$6)`,
        [e.event_type, e.severity, message, driverId, bookingId, createdAt]
      );
    }

    await client.query("commit");
    console.log(
      `Added ${NEW_DRIVERS.length} candidate drivers (skipping existing), ${bookingsAdded} new bookings, and ${EVENTS.length} system events.`
    );
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Seed-extra failed:", err.message);
  process.exit(1);
});
