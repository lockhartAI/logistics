import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { driverIdMismatch, requireDriverSession } from "@/lib/driver/auth";

export const runtime = "nodejs";

type Action = "en-route" | "arrived" | "collected" | "completed";
const ACTIONS: Action[] = ["en-route", "arrived", "collected", "completed"];

// Drives the driver console's Navigate / Arrived / Passenger On Board /
// Complete Trip buttons. "arrived" has no dedicated status in the
// deliveries.status vocabulary (incoming/searching/assigned/en-route/
// collected/completed/cancelled), so it's logged as a system event only —
// the trip stays "en-route" in the Booking Queue/map until the passenger is
// actually collected.
export async function POST(request: Request, { params }: { params: Promise<{ deliveryId: string }> }) {
  const auth = await requireDriverSession();
  if ("error" in auth) return auth.error;
  const { driverId } = auth.session;

  const { deliveryId } = await params;
  const body = await request.json().catch(() => null);
  const action = body?.action as Action | undefined;

  const mismatch = driverIdMismatch(auth.session, body?.driverId);
  if (mismatch) return mismatch;

  if (!deliveryId || !action || !ACTIONS.includes(action)) {
    return NextResponse.json({ error: "deliveryId and a valid action are required" }, { status: 400 });
  }

  const pool = getDbPool();
  const deliveryRes = await pool.query(`select reference, driver_id, vehicle_id, status from deliveries where id = $1`, [deliveryId]);
  const delivery = deliveryRes.rows[0];
  if (!delivery) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }
  if (delivery.driver_id !== driverId) {
    return NextResponse.json({ error: "This booking is not assigned to you" }, { status: 403 });
  }

  if (action === "arrived") {
    await logSystemEvent(pool, {
      eventType: "driver_arrived",
      severity: "info",
      message: `Driver arrived at pickup for ${delivery.reference}`,
      driverId,
      deliveryId,
    });
    return NextResponse.json({ ok: true, status: delivery.status });
  }

  const nextStatus = action; // "en-route" | "collected" | "completed"
  await pool.query(`update deliveries set status = $1 where id = $2`, [nextStatus, deliveryId]);
  await pool.query(`insert into delivery_status_history (delivery_id, status, note) values ($1, $2, $3)`, [
    deliveryId,
    nextStatus,
    "Updated from driver app",
  ]);
  await logSystemEvent(pool, {
    eventType: `trip_${nextStatus.replace("-", "_")}`,
    severity: "info",
    message: `${delivery.reference} marked ${nextStatus} by driver`,
    driverId,
    deliveryId,
  });

  if (action === "completed") {
    await pool.query(`update drivers set status = 'available' where id = $1`, [driverId]);
    if (delivery.vehicle_id) {
      await pool.query(`update vehicles set status = 'available' where id = $1`, [delivery.vehicle_id]);
    }
  }

  return NextResponse.json({ ok: true, status: nextStatus });
}
