// Ensures at least 6 drivers are genuinely "available" and spread across
// real, non-clustered southern-Tasmania locations so the Twilio nearest-
// driver dispatch has a realistic pool to search. UPDATE-only (plus one
// new driver row) — never touches bookings, never truncates anything, and
// only repositions drivers that aren't currently tied to an active booking
// (checked below), so it's safe to re-run at any time.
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

// Real, well-separated southern-Tasmania points — deliberately not the
// depot/base cluster the seed data otherwise gravitates toward.
const PLACEMENTS = [
  { name: "Marcus Ah Kit", area: "Hobart CBD", lat: -42.8821, lng: 147.3272, heading: 15 },
  { name: "Tyler Bragg", area: "Kingston", lat: -42.9767, lng: 147.305, heading: 210 },
  { name: "Harper Wills", area: "Blackmans Bay", lat: -43.0068, lng: 147.3192, heading: 330 },
  { name: "Freya Callahan", area: "Rosny Park", lat: -42.8703, lng: 147.3661, heading: 70 },
  { name: "Ngoc Tran", area: "Tasman Bridge", lat: -42.872, lng: 147.352, heading: 100 },
];

const NEW_DRIVER = {
  name: "Ruby Sinclair",
  initials: "RS",
  phone: "0448 219 663",
  rating: 4.8,
  area: "Sandy Bay",
  lat: -42.8967,
  lng: 147.3378,
  heading: 260,
  vehicle: { rego: "QW-06-YB", type: "sedan", model: "Toyota Camry Hybrid", passengerCapacity: 4, wheelchair: false, fuel: 96 },
};

async function main() {
  const client = new Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    await client.query("begin");

    const depotRes = await client.query("select id from public.depots order by created_at asc limit 1");
    const depotId = depotRes.rows[0]?.id;
    if (!depotId) throw new Error("No base found — run scripts/seed.mjs first");

    for (const p of PLACEMENTS) {
      const driverRes = await client.query("select id, status from public.drivers where name = $1", [p.name]);
      const driver = driverRes.rows[0];
      if (!driver) {
        console.warn(`Skipping ${p.name} — no matching driver row found.`);
        continue;
      }

      const activeJob = await client.query(
        `select reference from public.deliveries
         where driver_id = $1 and status in ('assigned', 'en-route', 'collected')
         limit 1`,
        [driver.id]
      );
      if (activeJob.rows.length > 0) {
        console.warn(`Skipping ${p.name} — currently on active job ${activeJob.rows[0].reference}, leaving untouched.`);
        continue;
      }

      await client.query(
        `update public.drivers
         set status = 'available', lat = $2, lng = $3, heading = $4, location_label = $5
         where id = $1`,
        [driver.id, p.lat, p.lng, p.heading, `${p.area}, TAS`]
      );
      await client.query(`update public.vehicles set status = 'available' where driver_id = $1`, [driver.id]);
      console.log(`${p.name.padEnd(20)} -> available @ ${p.area} (${p.lat}, ${p.lng})`);
    }

    const existingNew = await client.query("select id from public.drivers where name = $1", [NEW_DRIVER.name]);
    if (existingNew.rows.length === 0) {
      const driverRes = await client.query(
        `insert into public.drivers
           (depot_id, name, initials, phone, rating, status, location_label, lat, lng, heading, capacity_used_pct)
         values ($1,$2,$3,$4,$5,'available',$6,$7,$8,$9,0)
         returning id`,
        [depotId, NEW_DRIVER.name, NEW_DRIVER.initials, NEW_DRIVER.phone, NEW_DRIVER.rating, `${NEW_DRIVER.area}, TAS`, NEW_DRIVER.lat, NEW_DRIVER.lng, NEW_DRIVER.heading]
      );
      const driverId = driverRes.rows[0].id;
      await client.query(
        `insert into public.vehicles (driver_id, rego, type, model, passenger_capacity, wheelchair_accessible, fuel_level_pct, status)
         values ($1,$2,$3,$4,$5,$6,$7,'available')`,
        [
          driverId,
          NEW_DRIVER.vehicle.rego,
          NEW_DRIVER.vehicle.type,
          NEW_DRIVER.vehicle.model,
          NEW_DRIVER.vehicle.passengerCapacity,
          NEW_DRIVER.vehicle.wheelchair,
          NEW_DRIVER.vehicle.fuel,
        ]
      );
      console.log(`${NEW_DRIVER.name.padEnd(20)} -> available @ ${NEW_DRIVER.area} (${NEW_DRIVER.lat}, ${NEW_DRIVER.lng}) [new driver]`);
    } else {
      await client.query(
        `update public.drivers set status = 'available', lat = $2, lng = $3, heading = $4, location_label = $5 where id = $1`,
        [existingNew.rows[0].id, NEW_DRIVER.lat, NEW_DRIVER.lng, NEW_DRIVER.heading, `${NEW_DRIVER.area}, TAS`]
      );
      await client.query(`update public.vehicles set status = 'available' where driver_id = $1`, [existingNew.rows[0].id]);
      console.log(`${NEW_DRIVER.name.padEnd(20)} -> available @ ${NEW_DRIVER.area} (${NEW_DRIVER.lat}, ${NEW_DRIVER.lng}) [already existed]`);
    }

    const countRes = await client.query("select count(*) from public.drivers where status = 'available'");
    await client.query("commit");
    console.log(`\nDone. ${countRes.rows[0].count} drivers are now available.`);
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("set-available-drivers failed:", err.message);
  process.exit(1);
});
