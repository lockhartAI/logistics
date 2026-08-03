import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { driverIdMismatch, requireDriverSession } from "@/lib/driver/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireDriverSession();
  if ("error" in auth) return auth.error;
  const { driverId } = auth.session;

  const body = await request.json().catch(() => null);
  const lat = typeof body?.lat === "number" ? body.lat : null;
  const lng = typeof body?.lng === "number" ? body.lng : null;
  const heading = typeof body?.heading === "number" ? body.heading : null;
  const speed = typeof body?.speed === "number" ? body.speed : null;

  const mismatch = driverIdMismatch(auth.session, body?.driverId);
  if (mismatch) return mismatch;

  if (lat === null || lng === null) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  const pool = getDbPool();
  const res = await pool.query(
    `update drivers
     set lat = $2, lng = $3, heading = $4, speed = $5, last_seen_at = now(), location_updated_at = now()
     where id = $1
     returning id`,
    [driverId, lat, lng, heading, speed]
  );

  if (res.rowCount === 0) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
