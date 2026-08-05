import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { requireDriverSession } from "@/lib/driver/auth";

export const runtime = "nodejs";

// Driver-triggered SOS. Deliberately a separate flag from drivers.status —
// a driver mid-trip must be able to raise this without losing their real
// "on-job" status or booking assignment (see supabase/migrations/0011_emergency_flag.sql).
export async function POST() {
  const auth = await requireDriverSession();
  if ("error" in auth) return auth.error;
  const { driverId } = auth.session;

  const pool = getDbPool();
  const current = await pool.query(`select name from drivers where id = $1`, [driverId]);
  const driver = current.rows[0];
  if (!driver) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }

  await pool.query(`update drivers set emergency = true, emergency_at = now() where id = $1`, [driverId]);
  await logSystemEvent(pool, {
    eventType: "driver_emergency",
    severity: "critical",
    message: `${driver.name} triggered an SOS alert`,
    driverId,
  });

  return NextResponse.json({ ok: true });
}
