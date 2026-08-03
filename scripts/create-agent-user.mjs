// Creates a pre-confirmed agent (dispatcher) account directly via SQL,
// bypassing Supabase's rate-limited signup email. This is the only
// supported way to provision an agent account per Phase 3.5 — there is no
// public sign-up route, and role is never client-selectable.
//
// Usage: node scripts/create-agent-user.mjs <email> <password> "<Full Name>"
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const [, , EMAIL, PASSWORD, FULL_NAME] = process.argv;

if (!EMAIL || !PASSWORD) {
  console.error('Usage: node scripts/create-agent-user.mjs <email> <password> "<Full Name>"');
  process.exit(1);
}
if (PASSWORD.length < 8) {
  console.error("Password must be at least 8 characters.");
  process.exit(1);
}

const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  const existing = await client.query("select id from auth.users where email = $1", [EMAIL]);
  if (existing.rows.length > 0) {
    console.log("User already exists:", existing.rows[0].id);
    process.exit(0);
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
       now(), $3::jsonb, $4::jsonb,
       now(), now(), '', '', '', '', '', ''
     ) returning id`,
    [
      EMAIL,
      PASSWORD,
      JSON.stringify({ provider: "email", providers: ["email"], role: "agent" }),
      JSON.stringify({ full_name: FULL_NAME ?? null }),
    ]
  );
  const userId = userRes.rows[0].id;

  await client.query(
    `insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
     values (gen_random_uuid(), $1, $2::uuid, $3::jsonb, 'email', now(), now())`,
    [String(userId), userId, JSON.stringify({ sub: userId, email: EMAIL, email_verified: true })]
  );

  await client.query("commit");
  console.log("Created agent user:", userId, EMAIL);
} catch (err) {
  await client.query("rollback");
  throw err;
} finally {
  await client.end();
}
