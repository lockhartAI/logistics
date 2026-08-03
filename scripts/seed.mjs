// Seeds realistic Harbour City Cabs taxi-booking data for southern Tasmania.
// Server-only script — never import this file or DATABASE_URL from client code.
// Safe to re-run: truncates the five app tables before inserting.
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

// Approximate southern-Tasmania suburb centroids.
const SUBURBS = {
  CAMBRIDGE: { suburb: "Cambridge", state: "TAS", lat: -42.8386, lng: 147.4989 },
  HOBART_CBD: { suburb: "Hobart", state: "TAS", lat: -42.8821, lng: 147.3272 },
  ROSNY_PARK: { suburb: "Rosny Park", state: "TAS", lat: -42.8703, lng: 147.3661 },
  KINGSTON: { suburb: "Kingston", state: "TAS", lat: -42.9767, lng: 147.305 },
  GLENORCHY: { suburb: "Glenorchy", state: "TAS", lat: -42.8342, lng: 147.2716 },
};

// Small deterministic jitter so co-located drivers don't stack exactly.
function jitter(n, seed) {
  return n + (((seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.01;
}

const DEPOT = {
  name: "Harbour City Cabs — Cambridge Base",
  address: "12 Kennedy Drive, Cambridge TAS 7170",
  ...SUBURBS.CAMBRIDGE,
  postcode: "7170",
};

const DRIVERS = [
  { name: "Liam Fitzgerald", initials: "LF", phone: "0412 887 331", rating: 4.9, status: "on-job", suburb: "HOBART_CBD", heading: 45, vehicle: { rego: "BQ-67-NR", type: "sedan", model: "Toyota Camry Hybrid", passengerCapacity: 4, wheelchair: false, fuel: 82 } },
  { name: "Chloe Nguyen", initials: "CN", phone: "0433 219 004", rating: 4.8, status: "on-job", suburb: "KINGSTON", heading: 190, vehicle: { rego: "CT-14-XW", type: "suv", model: "Hyundai Ioniq 5", passengerCapacity: 4, wheelchair: false, fuel: 91 } },
  { name: "Marcus Ah Kit", initials: "MA", phone: "0401 552 719", rating: 4.7, status: "available", suburb: "CAMBRIDGE", heading: 0, vehicle: { rego: "DX-52-GH", type: "sedan", model: "Toyota Camry Hybrid", passengerCapacity: 4, wheelchair: false, fuel: 100 } },
  { name: "Priya Chandran", initials: "PC", phone: "0466 903 214", rating: 5.0, status: "on-job", suburb: "ROSNY_PARK", heading: 260, vehicle: { rego: "FJ-88-QP", type: "suv", model: "Toyota Kluger", passengerCapacity: 6, wheelchair: false, fuel: 76 } },
  { name: "Jake Sorensen", initials: "JS", phone: "0422 176 850", rating: 4.6, status: "on-job", suburb: "KINGSTON", heading: 20, vehicle: { rego: "GK-31-MZ", type: "maxi-van", model: "Toyota HiAce", passengerCapacity: 10, wheelchair: false, fuel: 64 } },
  { name: "Amara Osei", initials: "AO", phone: "0455 340 662", rating: 4.8, status: "on-job", suburb: "GLENORCHY", heading: 130, vehicle: { rego: "HR-09-VD", type: "wheelchair-accessible", model: "Toyota HiAce Wheelchair", passengerCapacity: 4, wheelchair: true, fuel: 55 } },
  { name: "Tyler Bragg", initials: "TB", phone: "0410 668 293", rating: 4.5, status: "available", suburb: "CAMBRIDGE", heading: 300, vehicle: { rego: "JL-77-KS", type: "sedan", model: "Toyota Camry Hybrid", passengerCapacity: 4, wheelchair: false, fuel: 100 } },
  { name: "Sienna Papadopoulos", initials: "SP", phone: "0439 725 118", rating: 4.9, status: "on-job", suburb: "KINGSTON", heading: 75, vehicle: { rego: "KM-40-RT", type: "wagon", model: "Skoda Octavia Wagon", passengerCapacity: 5, wheelchair: false, fuel: 88 } },
  { name: "Ngoc Tran", initials: "NT", phone: "0447 902 386", rating: 4.7, status: "offline", suburb: "CAMBRIDGE", heading: null, vehicle: { rego: "LP-63-WY", type: "sedan", model: "Toyota Camry Hybrid", passengerCapacity: 4, wheelchair: false, fuel: 40 } },
  { name: "Connor Blake", initials: "CB", phone: "0403 558 971", rating: 4.6, status: "on-job", suburb: "GLENORCHY", heading: 150, vehicle: { rego: "MN-25-TC", type: "suv", model: "Hyundai Santa Fe", passengerCapacity: 6, wheelchair: false, fuel: 70 } },
];

const HOUR = 60;
const BOOKINGS = [
  { reference: "BKG-5001", status: "incoming", priority: "express", source: "phone", customer: "Sarah Mitchell", callerPhone: "0412 555 021", pickup: { address: "14 Elizabeth St", area: "HOBART_CBD" }, dest: { address: "Hobart Airport", area: "CAMBRIDGE" }, passengers: 1, instructions: "Flight at 3:45pm — please be on time", window: "2:45 PM – 3:00 PM", driver: null, ageMin: 4 },
  { reference: "BKG-4998", status: "incoming", priority: "standard", source: "online", customer: "James O'Brien", callerPhone: "0433 118 442", pickup: { address: "8 Bayfield St", area: "ROSNY_PARK" }, dest: { address: "145 Elizabeth St", area: "HOBART_CBD" }, passengers: 2, instructions: null, window: "2:50 PM – 3:10 PM", driver: null, ageMin: 6 },
  { reference: "BKG-4995", status: "searching", priority: "standard", source: "phone", customer: "Grace Thompson", callerPhone: "0401 883 210", pickup: { address: "22 Main Rd", area: "GLENORCHY" }, dest: { address: "5 Channel Hwy", area: "KINGSTON" }, passengers: 1, instructions: null, window: "2:40 PM – 3:00 PM", driver: null, ageMin: 9 },
  { reference: "BKG-4990", status: "assigned", priority: "standard", source: "operator", customer: "David Chen", callerPhone: "0455 774 190", pickup: { address: "3 Argyle St", area: "HOBART_CBD" }, dest: { address: "12 Kennedy Dr", area: "CAMBRIDGE" }, passengers: 1, instructions: null, window: "2:15 PM – 2:30 PM", driver: "Liam Fitzgerald", distanceToPickup: 3.2, eta: 8, ageMin: 15 },
  { reference: "BKG-4987", status: "assigned", priority: "standard", source: "phone", customer: "Ella Rodriguez", callerPhone: "0433 220 087", pickup: { address: "22 Kingston Park Dr", area: "KINGSTON" }, dest: { address: "40 Macquarie St", area: "HOBART_CBD" }, passengers: 3, instructions: "Two large suitcases", window: "2:20 PM – 2:35 PM", driver: "Chloe Nguyen", distanceToPickup: 1.8, eta: 5, ageMin: 18 },
  { reference: "BKG-4981", status: "en-route", priority: "standard", source: "online", customer: "Noah Williams", callerPhone: "0466 903 214", pickup: { address: "67 Gordons Hill Rd", area: "ROSNY_PARK" }, dest: { address: "Salamanca Pl", area: "HOBART_CBD" }, passengers: 2, instructions: null, window: "2:00 PM – 2:15 PM", driver: "Priya Chandran", distanceToPickup: 2.4, eta: 6, ageMin: 22 },
  { reference: "BKG-4976", status: "en-route", priority: "standard", source: "phone", customer: "Isabella Clarke", callerPhone: "0403 558 971", pickup: { address: "5 Murray St", area: "HOBART_CBD" }, dest: { address: "9 Bayfield St", area: "ROSNY_PARK" }, passengers: 1, instructions: null, window: "1:50 PM – 2:05 PM", driver: "Connor Blake", distanceToPickup: 4.1, eta: 11, ageMin: 26 },
  { reference: "BKG-4970", status: "collected", priority: "standard", source: "phone", customer: "Oliver Bennett", callerPhone: "0439 725 118", pickup: { address: "88 Beach Rd", area: "KINGSTON" }, dest: { address: "Channel Court", area: "KINGSTON" }, passengers: 1, instructions: null, window: "1:40 PM – 1:55 PM", driver: "Sienna Papadopoulos", distanceToPickup: 1.1, eta: 3, ageMin: 30 },
  { reference: "BKG-4963", status: "assigned", priority: "express", source: "phone", customer: "Margaret Sullivan", callerPhone: "0412 300 558", pickup: { address: "40 Main Rd", area: "GLENORCHY" }, dest: { address: "Royal Hobart Hospital", area: "HOBART_CBD" }, passengers: 1, instructions: "Wheelchair access required", window: "2:30 PM – 2:45 PM", driver: "Amara Osei", distanceToPickup: 2.9, eta: 7, ageMin: 12 },
  { reference: "BKG-4958", status: "en-route", priority: "critical", source: "phone", customer: "Ryan Foster", callerPhone: "0422 176 850", pickup: { address: "18 Suncoast Dr", area: "KINGSTON" }, dest: { address: "Royal Hobart Hospital", area: "HOBART_CBD" }, passengers: 1, instructions: "Medical appointment — urgent", window: "1:35 PM – 1:45 PM", driver: "Jake Sorensen", distanceToPickup: 3.6, eta: 9, ageMin: 34 },
  { reference: "BKG-4950", status: "completed", priority: "standard", source: "online", customer: "Amelia Turner", callerPhone: "0410 668 293", pickup: { address: "14 Halley Ave", area: "CAMBRIDGE" }, dest: { address: "Hobart Airport", area: "CAMBRIDGE" }, passengers: 1, instructions: null, window: "9:30 AM – 9:45 AM", driver: "Tyler Bragg", ageMin: 5 * HOUR },
  { reference: "BKG-4944", status: "completed", priority: "standard", source: "phone", customer: "Lucas Martin", callerPhone: "0447 902 386", pickup: { address: "77 Liverpool St", area: "HOBART_CBD" }, dest: { address: "20 Gellibrand Dr", area: "CAMBRIDGE" }, passengers: 2, instructions: null, window: "9:00 AM – 9:15 AM", driver: "Ngoc Tran", ageMin: 5.5 * HOUR },
  { reference: "BKG-4938", status: "completed", priority: "standard", source: "operator", customer: "Chloe Harris", callerPhone: "0401 552 719", pickup: { address: "9 Bayfield St", area: "ROSNY_PARK" }, dest: { address: "12 East Derwent Hwy", area: "ROSNY_PARK" }, passengers: 1, instructions: null, window: "8:30 AM – 8:45 AM", driver: "Marcus Ah Kit", ageMin: 6 * HOUR },
  { reference: "BKG-4930", status: "cancelled", priority: "standard", source: "phone", customer: "Henry Baker", callerPhone: "0433 771 205", pickup: { address: "5 Channel Hwy", area: "KINGSTON" }, dest: { address: "145 Elizabeth St", area: "HOBART_CBD" }, passengers: 1, instructions: null, window: "8:00 AM – 8:15 AM", driver: null, delayReason: "Passenger cancelled before pickup", ageMin: 6.5 * HOUR },
];

const STATUS_FLOW = ["incoming", "searching", "assigned", "en-route", "collected", "completed"];

function historyForBooking(status, ageMin, note) {
  const now = Date.now();
  const startedAt = now - ageMin * 60_000;
  const steps =
    status === "cancelled"
      ? ["incoming", "searching", "cancelled"]
      : status === "completed"
        ? ["incoming", "assigned", "en-route", "collected", "completed"]
        : STATUS_FLOW.slice(0, STATUS_FLOW.indexOf(status) + 1);

  return steps.map((step, i) => ({
    status: step,
    note: step === "cancelled" ? note : null,
    changed_at: new Date(startedAt + (i * (now - startedAt)) / steps.length).toISOString(),
  }));
}

async function main() {
  const client = new Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    await client.query("begin");

    await client.query(
      "truncate table public.delivery_status_history, public.deliveries, public.vehicles, public.drivers, public.depots restart identity cascade"
    );

    const depotRes = await client.query(
      `insert into public.depots (name, address, suburb, state, postcode, lat, lng)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [DEPOT.name, DEPOT.address, DEPOT.suburb, DEPOT.state, DEPOT.postcode, DEPOT.lat, DEPOT.lng]
    );
    const depotId = depotRes.rows[0].id;

    const driverIdByName = new Map();
    for (let i = 0; i < DRIVERS.length; i++) {
      const d = DRIVERS[i];
      const loc = SUBURBS[d.suburb];
      const driverRes = await client.query(
        `insert into public.drivers
           (depot_id, name, initials, phone, rating, status, location_label, lat, lng, heading, capacity_used_pct)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0)
         returning id`,
        [
          depotId,
          d.name,
          d.initials,
          d.phone,
          d.rating,
          d.status,
          d.status === "offline" ? "Off shift" : `${loc.suburb}, ${loc.state}`,
          jitter(loc.lat, i + 1),
          jitter(loc.lng, i + 11),
          d.heading,
        ]
      );
      const driverId = driverRes.rows[0].id;
      driverIdByName.set(d.name, driverId);

      await client.query(
        `insert into public.vehicles (driver_id, rego, type, model, passenger_capacity, wheelchair_accessible, fuel_level_pct)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [driverId, d.vehicle.rego, d.vehicle.type, d.vehicle.model, d.vehicle.passengerCapacity, d.vehicle.wheelchair, d.vehicle.fuel]
      );
    }

    const vehicleIdByDriverId = new Map();
    const vehicleRows = await client.query("select id, driver_id from public.vehicles");
    for (const row of vehicleRows.rows) {
      if (row.driver_id) vehicleIdByDriverId.set(row.driver_id, row.id);
    }

    for (const b of BOOKINGS) {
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
            passenger_count, special_instructions, delay_reason)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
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
          jitter(pickupLoc.lat, b.reference.length),
          jitter(pickupLoc.lng, b.reference.length + 3),
          b.dest.address,
          destLoc.suburb,
          destLoc.state,
          jitter(destLoc.lat, b.reference.length + 6),
          jitter(destLoc.lng, b.reference.length + 9),
          (Math.abs(destLoc.lat - pickupLoc.lat) + Math.abs(destLoc.lng - pickupLoc.lng)) * 90,
          b.distanceToPickup ?? null,
          b.eta ?? null,
          b.window,
          requestedPickupAt,
          b.passengers,
          b.instructions,
          b.delayReason ?? null,
        ]
      );
      const bookingId = delRes.rows[0].id;

      const history = historyForBooking(b.status, b.ageMin, b.delayReason);
      for (const h of history) {
        await client.query(
          `insert into public.delivery_status_history (delivery_id, status, note, changed_at)
           values ($1, $2, $3, $4)`,
          [bookingId, h.status, h.note, h.changed_at]
        );
      }
    }

    await client.query("commit");
    console.log(
      `Seeded 1 base, ${DRIVERS.length} drivers, ${DRIVERS.length} taxis, ${BOOKINGS.length} bookings, and status history.`
    );
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
