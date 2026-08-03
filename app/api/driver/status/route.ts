import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { driverIdMismatch, requireDriverSession } from "@/lib/driver/auth";
import type { DriverStatus } from "@/lib/types";

export const runtime = "nodejs";

const ALLOWED: DriverStatus[] = ["available", "offline"];

export async function POST(request: Request) {
  const auth = await requireDriverSession();
  if ("error" in auth) return auth.error;
  const { driverId } = auth.session;

  const body = await request.json().catch(() => null);
  const status = body?.status as DriverStatus | undefined;

  const mismatch = driverIdMismatch(auth.session, body?.driverId);
  if (mismatch) return mismatch;

  if (!status || !ALLOWED.includes(status)) {
    return NextResponse.json({ error: "status must be 'available' or 'offline'" }, { status: 400 });
  }

  const pool = getDbPool();
  const current = await pool.query(`select status, name from drivers where id = $1`, [driverId]);
  const driver = current.rows[0];
  if (!driver) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }

  if (driver.status === "on-job") {
    return NextResponse.json({ error: "Complete the current trip before going offline" }, { status: 409 });
  }

  await pool.query(`update drivers set status = $1 where id = $2`, [status, driverId]);
  await logSystemEvent(pool, {
    eventType: status === "available" ? "driver_online" : "driver_offline",
    severity: "info",
    message: `${driver.name} went ${status === "available" ? "online" : "offline"}`,
    driverId,
  });

  return NextResponse.json({ ok: true, status });
}
