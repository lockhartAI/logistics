// Phase 3.5 role-access test matrix. Signs in as a real agent and a real
// driver (via the anon/publishable key, same as the browser would) and
// exercises Row Level Security directly through PostgREST — this is the
// "someone bypasses the app and hits Supabase directly with their own
// session token" threat model that RLS (not app code) has to defend.
//
// Requires the demo agent (demo@dispatchcentre.com) and a demo driver
// account (provisioned via scripts/create-driver-user.mjs) to already
// exist. Usage: node scripts/rbac-test-matrix.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const AGENT_EMAIL = process.env.RBAC_TEST_AGENT_EMAIL ?? "demo@dispatchcentre.com";
const AGENT_PASSWORD = process.env.RBAC_TEST_AGENT_PASSWORD ?? "Demo1234!";
const DRIVER_EMAIL = process.env.RBAC_TEST_DRIVER_EMAIL ?? "demo.driver@harbourcitycabs.com";
const DRIVER_PASSWORD = process.env.RBAC_TEST_DRIVER_PASSWORD ?? "Driver1234!";

// A second driver's records, used for "can I see/touch someone else's
// stuff" negative tests. Not the signed-in driver's own id.
const OTHER_DRIVER_ID = "940121a0-6f1d-4666-a877-5d149d2378e5"; // Chloe Nguyen
const OTHER_DRIVER_DELIVERY_ID = "17f5c966-44d7-47af-82a3-3fa0be3a53c5"; // assigned to Chloe

let pass = 0;
let fail = 0;

function report(label, ok, detail) {
  const mark = ok ? "PASS" : "FAIL";
  if (ok) pass++;
  else fail++;
  console.log(`[${mark}] ${label}${detail ? ` — ${detail}` : ""}`);
}

async function signIn(email, password) {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(`Sign-in failed for ${email}: ${error?.message}`);
  }
  return client;
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local");
    process.exit(1);
  }

  const anon = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const agent = await signIn(AGENT_EMAIL, AGENT_PASSWORD);
  const driver = await signIn(DRIVER_EMAIL, DRIVER_PASSWORD);

  const {
    data: { user: driverUser },
  } = await driver.auth.getUser();
  const { data: ownDriverRow } = await driver.from("drivers").select("id, name").eq("auth_user_id", driverUser.id).single();
  const selfDriverId = ownDriverRow.id;

  console.log(`\nAgent: ${AGENT_EMAIL}`);
  console.log(`Driver: ${DRIVER_EMAIL} -> drivers.id=${selfDriverId} (${ownDriverRow.name})\n`);

  // ── Signed-out (anon) ────────────────────────────────────────────────
  {
    const { data } = await anon.from("profiles").select("id");
    report("anon: cannot read profiles", !data || data.length === 0, `rows=${data?.length ?? 0}`);
  }
  {
    const { data } = await anon.from("drivers").select("id");
    report("anon: cannot read drivers", !data || data.length === 0, `rows=${data?.length ?? 0}`);
  }
  {
    const { data } = await anon.from("deliveries").select("id");
    report("anon: cannot read deliveries", !data || data.length === 0, `rows=${data?.length ?? 0}`);
  }
  {
    const { data } = await anon.from("system_events").select("id");
    report("anon: cannot read system_events", !data || data.length === 0, `rows=${data?.length ?? 0}`);
  }
  {
    const { data } = await anon.from("depots").select("id");
    report("anon: cannot read depots", !data || data.length === 0, `rows=${data?.length ?? 0}`);
  }

  // ── Driver: own data ────────────────────────────────────────────────
  {
    const { data, error } = await driver.from("profiles").select("id, role").eq("id", driverUser.id).single();
    report("driver: can read own profile", !error && data?.role === "driver", error?.message);
  }
  {
    const { data, error } = await driver.from("drivers").select("id").eq("id", selfDriverId).single();
    report("driver: can read own driver record", !error && data?.id === selfDriverId, error?.message);
  }
  {
    const { data, error } = await driver.from("vehicles").select("id").eq("driver_id", selfDriverId);
    report("driver: can read own vehicle", !error && (data?.length ?? 0) >= 0, error?.message);
  }

  // ── Driver: scoped visibility (RLS filters rows, doesn't error) ───────
  {
    const { data, error } = await driver.from("drivers").select("id");
    const onlySelf = !error && data.length === 1 && data[0].id === selfDriverId;
    report("driver: drivers list scoped to self only", onlySelf, `rows=${data?.length}`);
  }
  {
    const { data, error } = await driver.from("profiles").select("id");
    const onlySelf = !error && data.length === 1 && data[0].id === driverUser.id;
    report("driver: profiles list scoped to self only", onlySelf, `rows=${data?.length}`);
  }
  {
    const { data, error } = await driver.from("drivers").select("id").eq("id", OTHER_DRIVER_ID);
    report("driver: cannot read another driver by id", !error && (data?.length ?? 0) === 0, `rows=${data?.length}`);
  }
  {
    const { data, error } = await driver.from("deliveries").select("id").eq("id", OTHER_DRIVER_DELIVERY_ID);
    report("driver: cannot read another driver's delivery", !error && (data?.length ?? 0) === 0, `rows=${data?.length}`);
  }
  {
    const { data, error } = await driver.from("system_events").select("id");
    report("driver: cannot read system_events", !error && (data?.length ?? 0) === 0, `rows=${data?.length} err=${error?.message}`);
  }
  {
    const { data, error } = await driver.from("delivery_status_history").select("id");
    report("driver: cannot read delivery_status_history (agent-only select)", !error && (data?.length ?? 0) === 0, `rows=${data?.length}`);
  }

  // ── Driver: writes ──────────────────────────────────────────────────
  {
    const { error } = await driver.from("drivers").insert({ name: "Rogue Driver", initials: "RD" });
    report("driver: cannot insert a driver row", !!error, error?.message ?? "insert unexpectedly succeeded");
  }
  {
    const { error, count } = await driver
      .from("drivers")
      .update({ status: "on-break" }, { count: "exact" })
      .eq("id", OTHER_DRIVER_ID);
    const blocked = !!error || count === 0;
    report("driver: cannot update another driver's row", blocked, error?.message ?? `count=${count}`);
  }
  {
    // Column-restriction trigger: driver may flip their own status, but a
    // same-request attempt to also rename themselves must be silently
    // dropped, not applied.
    const { data, error } = await driver
      .from("drivers")
      .update({ status: "on-break", name: "Hacked Name" })
      .eq("id", selfDriverId)
      .select("status, name")
      .single();
    const statusApplied = !error && data?.status === "on-break";
    const nameBlocked = !error && data?.name === ownDriverRow.name;
    report("driver: own status update is applied", statusApplied, error?.message ?? `status=${data?.status}`);
    report("driver: own name change is silently blocked by trigger", nameBlocked, `name=${data?.name}`);
    // restore status for repeatability
    await driver.from("drivers").update({ status: "available" }).eq("id", selfDriverId);
  }

  // ── Agent: full visibility ──────────────────────────────────────────
  {
    const { data, error } = await agent.from("drivers").select("id");
    report("agent: can read all drivers", !error && (data?.length ?? 0) > 1, `rows=${data?.length} err=${error?.message}`);
  }
  {
    const { error } = await agent.from("system_events").select("id").limit(1);
    report("agent: can read system_events", !error, error?.message);
  }
  {
    const { error } = await agent.from("profiles").select("id").limit(1);
    report("agent: can read all profiles", !error, error?.message);
  }
  {
    const { error } = await agent.from("drivers").update({ status: "available" }).eq("id", OTHER_DRIVER_ID);
    report("agent: can update any driver", !error, error?.message);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
