// Provisions the two real Supabase Auth test accounts for Harbour City Cabs:
// one master-admin login (role='agent', is_master_admin=true) and one driver
// login (role='driver', linked to a real public.drivers record).
//
// Uses the Supabase Admin API (supabase.auth.admin.*) with the service-role
// key — never raw SQL against auth.users. Safe to re-run: an existing auth
// user for either email is reused (password reset, not duplicated), and the
// matching public.profiles row is upserted, not re-inserted. A driver's
// operational fields (name, phone, rating, status, etc.) are never touched —
// only drivers.auth_user_id is set, exactly like scripts/create-driver-user.mjs.
//
// Requires SUPABASE_SERVICE_ROLE_KEY in .env.local (Supabase Dashboard >
// Project Settings > API > service_role secret key). This key bypasses RLS —
// it is read here only from .env.local, only used server-side, and must
// never be committed or shipped to the browser.
//
// Usage: node scripts/create-master-and-driver-accounts.mjs
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DATABASE_URL = process.env.DATABASE_URL;

if (!SERVICE_ROLE_KEY) {
  console.error(
    [
      "",
      "SUPABASE_SERVICE_ROLE_KEY is missing from .env.local.",
      "",
      "Where to get it:",
      "  1. Open https://supabase.com/dashboard",
      "  2. Select this project (URL: " + (SUPABASE_URL ?? "<NEXT_PUBLIC_SUPABASE_URL not set>") + ")",
      "  3. Project Settings > API > 'Project API keys'",
      "  4. Copy the 'service_role' secret key (NOT the anon/publishable key)",
      "",
      "Add it to .env.local (which is already gitignored) as:",
      "  SUPABASE_SERVICE_ROLE_KEY=<the key>",
      "",
      "This key bypasses Row Level Security — never commit it, never put it",
      "in NEXT_PUBLIC_* variables, and never reference it from client code.",
      "",
    ].join("\n")
  );
  process.exit(1);
}
if (!SUPABASE_URL) {
  console.error("NEXT_PUBLIC_SUPABASE_URL is missing from .env.local.");
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("DATABASE_URL is missing from .env.local.");
  process.exit(1);
}

const ADMIN_EMAIL = "admin.harbourcitycabs@example.com";
const DRIVER_EMAIL = "driver.harbourcitycabs@example.com";

function generatePassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#%^&*-_+=";
  const all = upper + lower + digits + symbols;
  const pick = (set) => set[crypto.randomInt(set.length)];
  const required = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(symbols)];
  while (required.length < 20) required.push(pick(all));
  for (let i = required.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [required[i], required[j]] = [required[j], required[i]];
  }
  return required.join("");
}

const pg = new Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
await pg.connect();

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Read-only lookup against auth.users — never inserts/updates it directly.
// All actual account creation/password changes go through the Admin API.
async function findAuthUserIdByEmail(email) {
  const res = await pg.query("select id from auth.users where email = $1", [email]);
  return res.rows[0]?.id ?? null;
}

async function upsertAuthUser(email, fullName) {
  const password = generatePassword();
  const existingId = await findAuthUserIdByEmail(email);

  if (existingId) {
    const { data, error } = await admin.auth.admin.updateUserById(existingId, {
      password,
      email_confirm: true,
    });
    if (error) throw new Error(`Failed to update existing user ${email}: ${error.message}`);
    return { id: data.user.id, password, reused: true };
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw new Error(`Failed to create user ${email}: ${error.message}`);
  return { id: data.user.id, password, reused: false };
}

async function pickDriverFor(driverUserId) {
  // Reuse whatever this login was linked to on a previous run, if any.
  const already = await pg.query(
    `select id, name from public.drivers where auth_user_id = $1
     union
     select d.id, d.name from public.drivers d
       join public.profiles p on p.driver_id = d.id
     where p.id = $1`,
    [driverUserId]
  );
  if (already.rows.length > 0) return already.rows[0];

  // Otherwise pick one real, currently-unlinked driver — prefer 'available'.
  const candidate = await pg.query(
    `select id, name from public.drivers
     where auth_user_id is null
       and id not in (select driver_id from public.profiles where driver_id is not null)
     order by (status = 'available') desc, name asc
     limit 1`
  );
  if (candidate.rows.length === 0) {
    throw new Error("No unlinked public.drivers record available to link the driver test account to.");
  }
  return candidate.rows[0];
}

try {
  console.log("Provisioning master-admin account...");
  const masterAdmin = await upsertAuthUser(ADMIN_EMAIL, "Master Admin");

  console.log("Provisioning driver account...");
  const driverUser = await upsertAuthUser(DRIVER_EMAIL, null);

  const driver = await pickDriverFor(driverUser.id);

  // Link the drivers row the app actually reads from (drivers.auth_user_id —
  // see app/driver/page.tsx / public.current_driver_id()). Only this one
  // column is touched; every other field on the row is left exactly as-is.
  await pg.query(`update public.drivers set auth_user_id = $1 where id = $2 and auth_user_id is distinct from $1`, [
    driverUser.id,
    driver.id,
  ]);

  // Upsert profiles via the service-role client — bypasses RLS by design,
  // since normal users are (correctly) blocked from setting role,
  // is_master_admin or driver_id on themselves.
  const { error: adminProfileError } = await admin
    .from("profiles")
    .upsert(
      { id: masterAdmin.id, email: ADMIN_EMAIL, full_name: "Master Admin", role: "agent", is_master_admin: true, driver_id: null },
      { onConflict: "id" }
    );
  if (adminProfileError) throw new Error(`Failed to upsert master-admin profile: ${adminProfileError.message}`);

  const { error: driverProfileError } = await admin
    .from("profiles")
    .upsert(
      { id: driverUser.id, email: DRIVER_EMAIL, full_name: driver.name, role: "driver", is_master_admin: false, driver_id: driver.id },
      { onConflict: "id" }
    );
  if (driverProfileError) throw new Error(`Failed to upsert driver profile: ${driverProfileError.message}`);

  // Audit trail — records that a reset happened and for which account,
  // never the password itself.
  await pg.query(
    `insert into system_events (event_type, severity, message) values ($1, $2, $3), ($1, $2, $4)`,
    [
      "credential_reset",
      "warning",
      `Master admin credentials ${masterAdmin.reused ? "reset" : "created"} for ${ADMIN_EMAIL} via provisioning script`,
      `Driver credentials ${driverUser.reused ? "reset" : "created"} for ${DRIVER_EMAIL} (linked to ${driver.name}) via provisioning script`,
    ]
  );

  console.log("\n=== MASTER ADMIN LOGIN ===");
  console.log(`Email: ${ADMIN_EMAIL}`);
  console.log(`Temporary password: ${masterAdmin.password}`);
  console.log(`Auth user UUID: ${masterAdmin.id}`);
  console.log(`Account ${masterAdmin.reused ? "reused (password reset)" : "created"}`);
  console.log("Redirect: /dispatch (operator dashboard)");

  console.log("\n=== DRIVER LOGIN ===");
  console.log(`Email: ${DRIVER_EMAIL}`);
  console.log(`Temporary password: ${driverUser.password}`);
  console.log(`Auth user UUID: ${driverUser.id}`);
  console.log(`Account ${driverUser.reused ? "reused (password reset)" : "created"}`);
  console.log(`Linked driver: ${driver.name}`);
  console.log(`Driver UUID: ${driver.id}`);
  console.log("Redirect: /driver");
  console.log("\nPasswords are shown here only — not written to any file.");
} finally {
  await pg.end();
}
