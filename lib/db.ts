import { Pool } from "pg";

// Trusted server-side writes that have no Supabase session to act as (Twilio
// webhooks, and now the pre-auth driver PWA API routes) can't use the
// RLS-scoped browser/server clients (lib/supabase/client.ts,
// lib/supabase/server.ts) — RLS default-denies anon/unauthenticated writes
// on every table (see supabase/migrations/0002_auth_and_write_access.sql).
// This mirrors the existing scripts/*.mjs pattern: connect directly via
// DATABASE_URL, which bypasses RLS entirely. Server-only — never import
// from a "use client" component.
//
// NOTE (Phase 3B): the /api/driver/** routes that use this pool currently
// trust whatever driverId the client sends, with no session to verify it
// against — that's intentional for this phase (no mock auth), but it means
// those routes are wide open until real driver authentication lands and
// each route is updated to check the authenticated session's linked driver.
declare global {
  var __dbPool: Pool | undefined;
}

export function getDbPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }
  if (!global.__dbPool) {
    global.__dbPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
    });
  }
  return global.__dbPool;
}
