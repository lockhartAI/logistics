// Phase 3.5 HTTP-level access matrix. Drives the *actual* running Next.js
// server (proxy.ts + Server Component layouts + API routes) with real
// cookie-based sessions, the same way a browser would — as opposed to
// scripts/rbac-test-matrix.mjs, which drives Postgres RLS directly.
//
// Requires the dev/prod server to already be running (default
// http://localhost:3417) and the demo agent + demo driver accounts from
// scripts/create-agent-user.mjs / create-driver-user.mjs to exist.
//
// Usage: node scripts/http-access-matrix.mjs [baseUrl]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServerClient } from "@supabase/ssr";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const BASE_URL = process.argv[2] ?? "http://localhost:3417";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const AGENT_EMAIL = process.env.RBAC_TEST_AGENT_EMAIL ?? "demo@dispatchcentre.com";
const AGENT_PASSWORD = process.env.RBAC_TEST_AGENT_PASSWORD ?? "Demo1234!";
const DRIVER_EMAIL = process.env.RBAC_TEST_DRIVER_EMAIL ?? "demo.driver@harbourcitycabs.com";
const DRIVER_PASSWORD = process.env.RBAC_TEST_DRIVER_PASSWORD ?? "Driver1234!";

let pass = 0;
let fail = 0;
function report(label, ok, detail) {
  const mark = ok ? "PASS" : "FAIL";
  if (ok) pass++;
  else fail++;
  console.log(`[${mark}] ${label}${detail ? ` — ${detail}` : ""}`);
}

// Builds a real @supabase/ssr cookie jar for `email` by signing in through
// the actual auth-js + cookie-chunking logic (not a hand-rolled
// approximation), then returns the resulting `Cookie:` header value.
async function cookieHeaderFor(email, password) {
  const jar = new Map();
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function fetchStatus(pathAndQuery, { cookie, method = "GET", body } = {}) {
  const res = await fetch(`${BASE_URL}${pathAndQuery}`, {
    method,
    redirect: "manual",
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const location = res.headers.get("location");
  return { status: res.status, location };
}

function redirectsTo(result, expectedPathPrefix) {
  if (result.status !== 307 && result.status !== 308 && result.status !== 302) return false;
  if (!result.location) return false;
  const loc = new URL(result.location, BASE_URL);
  return loc.pathname.startsWith(expectedPathPrefix);
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local");
    process.exit(1);
  }

  console.log(`Target: ${BASE_URL}\n`);

  // ── Signed-out ──────────────────────────────────────────────────────
  for (const p of ["/", "/dispatch", "/driver", "/booking-queue", "/fleet-registry", "/logs", "/settings"]) {
    const r = await fetchStatus(p);
    report(`signed-out: ${p} redirects to /login`, redirectsTo(r, "/login"), `status=${r.status} location=${r.location}`);
  }
  {
    const r = await fetchStatus("/api/driver/status", { method: "POST", body: { status: "available" } });
    report("signed-out: POST /api/driver/status -> 401", r.status === 401, `status=${r.status}`);
  }
  {
    const r = await fetchStatus("/api/voice/token", { method: "POST" });
    report("signed-out: POST /api/voice/token -> 401", r.status === 401, `status=${r.status}`);
  }

  // ── Twilio webhooks reachable without a session (proxy allowlist) ────
  // These aren't expected to return 200 without a valid signature — only
  // that proxy.ts doesn't bounce them to /login first. A signature-reject
  // (400/403) or TwiML error response proves the request reached the
  // route handler.
  for (const p of ["/api/voice/incoming", "/api/voice/gather", "/api/voice/driver-status"]) {
    const r = await fetchStatus(p, { method: "POST" });
    report(`Twilio webhook reachable (not redirected to /login): ${p}`, !redirectsTo(r, "/login"), `status=${r.status}`);
  }

  // ── Agent session ───────────────────────────────────────────────────
  const agentCookie = await cookieHeaderFor(AGENT_EMAIL, AGENT_PASSWORD);
  {
    const r = await fetchStatus("/", { cookie: agentCookie });
    report("agent: / routes to /dispatch", redirectsTo(r, "/dispatch"), `status=${r.status} location=${r.location}`);
  }
  {
    const r = await fetchStatus("/dispatch", { cookie: agentCookie });
    report("agent: can load /dispatch", r.status === 200, `status=${r.status}`);
  }
  {
    const r = await fetchStatus("/driver", { cookie: agentCookie });
    report("agent: /driver bounces to /dispatch (no driver PWA shell)", redirectsTo(r, "/dispatch"), `status=${r.status} location=${r.location}`);
  }
  {
    const r = await fetchStatus("/login", { cookie: agentCookie });
    report("agent: /login (already signed in) redirects away", redirectsTo(r, "/dispatch"), `status=${r.status} location=${r.location}`);
  }

  // ── Driver session ──────────────────────────────────────────────────
  const driverCookie = await cookieHeaderFor(DRIVER_EMAIL, DRIVER_PASSWORD);
  {
    const r = await fetchStatus("/", { cookie: driverCookie });
    report("driver: / routes to /driver", redirectsTo(r, "/driver"), `status=${r.status} location=${r.location}`);
  }
  {
    const r = await fetchStatus("/driver", { cookie: driverCookie });
    report("driver: can load /driver console", r.status === 200, `status=${r.status}`);
  }
  for (const p of ["/dispatch", "/booking-queue", "/fleet-registry", "/fleet-tracking", "/logs", "/settings"]) {
    const r = await fetchStatus(p, { cookie: driverCookie });
    report(`driver: ${p} bounces to /driver (agent-only page)`, redirectsTo(r, "/driver"), `status=${r.status} location=${r.location}`);
  }
  {
    const r = await fetchStatus("/api/voice/token", { method: "POST", cookie: driverCookie });
    report("driver: POST /api/voice/token -> 403 (agent-only)", r.status === 403, `status=${r.status}`);
  }
  {
    // Tamper attempt: driver's own session, but claiming someone else's
    // driverId in the body.
    const r = await fetchStatus("/api/driver/status", {
      method: "POST",
      cookie: driverCookie,
      body: { status: "available", driverId: "940121a0-6f1d-4666-a877-5d149d2378e5" },
    });
    report("driver: cannot spoof another driverId in request body -> 403", r.status === 403, `status=${r.status}`);
  }
  {
    const r = await fetchStatus("/api/driver/status", { method: "POST", cookie: driverCookie, body: { status: "available" } });
    report("driver: can update own status via API -> 200", r.status === 200, `status=${r.status}`);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
