import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { requireAgentSession } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireAgentSession();
  if ("error" in auth) return auth.error;

  const body = await request.json().catch(() => null);
  const driverId = typeof body?.driverId === "string" ? body.driverId : null;
  if (!driverId) {
    return NextResponse.json({ error: "driverId is required" }, { status: 400 });
  }

  const pool = getDbPool();
  const current = await pool.query(`select name, emergency from drivers where id = $1`, [driverId]);
  const driver = current.rows[0];
  if (!driver) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }
  if (!driver.emergency) {
    return NextResponse.json({ ok: true });
  }

  await pool.query(`update drivers set emergency = false, emergency_at = null where id = $1`, [driverId]);
  await logSystemEvent(pool, {
    eventType: "driver_emergency_cleared",
    severity: "warning",
    message: `SOS alert for ${driver.name} cleared by ${auth.session.email ?? "an operator"}`,
    driverId,
  });

  return NextResponse.json({ ok: true });
}
