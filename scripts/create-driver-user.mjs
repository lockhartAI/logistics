// Creates a pre-confirmed driver account directly via SQL and links it to
// exactly one existing public.drivers record via auth_user_id. This is the
// only supported way to provision a driver login per Phase 3.5 — drivers
// never self-register, and a driver account with no linked drivers row is
// deliberately refused sign-in (see app/driver/page.tsx).
//
// Usage: node scripts/create-driver-user.mjs <email> <password> <driverId>
// Run with no driverId to list unlinked drivers you can pass in.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const [, , EMAIL, PASSWORD, DRIVER_ID] = process.argv;

const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  if (!EMAIL || !PASSWORD || !DRIVER_ID) {
    console.error("Usage: node scripts/create-driver-user.mjs <email> <password> <driverId>\n");
    const unlinked = await client.query(
      `select id, name, phone from public.drivers where auth_user_id is null order by name`
    );
    if (unlinked.rows.length === 0) {
      console.error("No unlinked drivers found — every driver already has an account.");
    } else {
      console.error("Unlinked drivers you can link:");
      for (const row of unlinked.rows) {
        console.error(`  ${row.id}  ${row.name}${row.phone ? `  (${row.phone})` : ""}`);
      }
    }
    process.exit(1);
  }
  if (PASSWORD.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }

  const driverRes = await client.query(`select id, name, auth_user_id from public.drivers where id = $1`, [DRIVER_ID]);
  const driver = driverRes.rows[0];
  if (!driver) {
    console.error("No driver found with id:", DRIVER_ID);
    process.exit(1);
  }
  if (driver.auth_user_id) {
    console.error(`Driver ${driver.name} (${DRIVER_ID}) is already linked to account ${driver.auth_user_id}`);
    process.exit(1);
  }

  const existing = await client.query("select id from auth.users where email = $1", [EMAIL]);
  if (existing.rows.length > 0) {
    console.error("A user with this email already exists:", existing.rows[0].id);
    process.exit(1);
  }

  await client.query("begin");

  const userRes = await client.query(
    `insert into auth.users (
       instance_id, id, aud, role, email, encrypted_password,
       email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
       created_at, updated_at, confirmation_token, recovery_token,
       email_change_token_new, email_change, email_change_token_current, reauthentication_token
     ) values (
       '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
       $1, crypt($2, gen_salt('bf')),
       now(), $3::jsonb, '{}'::jsonb,
       now(), now(), '', '', '', '', '', ''
     ) returning id`,
    [EMAIL, PASSWORD, JSON.stringify({ provider: "email", providers: ["email"], role: "driver" })]
  );
  const userId = userRes.rows[0].id;

  await client.query(
    `insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
     values (gen_random_uuid(), $1, $2::uuid, $3::jsonb, 'email', now(), now())`,
    [String(userId), userId, JSON.stringify({ sub: userId, email: EMAIL, email_verified: true })]
  );

  await client.query(`update public.drivers set auth_user_id = $1 where id = $2`, [userId, DRIVER_ID]);

  await client.query("commit");
  console.log(`Created driver user: ${userId} (${EMAIL}) linked to driver ${driver.name} (${DRIVER_ID})`);
} catch (err) {
  await client.query("rollback");
  throw err;
} finally {
  await client.end();
}
