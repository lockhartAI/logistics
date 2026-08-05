import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { requireAgentSession, requireMasterAdmin } from "@/lib/auth/session";

export const runtime = "nodejs";

// Logs the start of a master-admin "view as driver" session. The admin's
// real Supabase session is never modified — see app/driver/page.tsx, which
// grants a read-only view of the target driver's console to an
// authenticated is_master_admin agent, gated on this same check.
export async function POST(request: Request) {
  const auth = await requireAgentSession();
  if ("error" in auth) return auth.error;
  const forbidden = requireMasterAdmin(auth.session);
  if (forbidden) return forbidden;

  const body = await request.json().catch(() => null);
  const driverId = typeof body?.driverId === "string" ? body.driverId : null;
  if (!driverId) {
    return NextResponse.json({ error: "driverId is required" }, { status: 400 });
  }

  const pool = getDbPool();
  const current = await pool.query(`select name from drivers where id = $1`, [driverId]);
  const driver = current.rows[0];
  if (!driver) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }

  await logSystemEvent(pool, {
    eventType: "admin_impersonation_started",
    severity: "warning",
    message: `${auth.session.email ?? "Master admin"} started viewing the app as ${driver.name}`,
    driverId,
  });

  return NextResponse.json({ ok: true, driverName: driver.name });
}
