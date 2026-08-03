import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { acceptOffer, rejectOffer } from "@/lib/twilio/dispatch";
import { driverIdMismatch, requireDriverSession } from "@/lib/driver/auth";

export const runtime = "nodejs";

// In-app equivalent of the phone IVR's "press 1 to accept, press 2 to
// reject" flow (app/api/voice/driver-offer + driver-response) — same
// underlying accept/reject logic, just triggered from a button tap instead
// of a DTMF digit.
export async function POST(request: Request, { params }: { params: Promise<{ offerId: string }> }) {
  const auth = await requireDriverSession();
  if ("error" in auth) return auth.error;
  const { driverId } = auth.session;

  const { offerId } = await params;
  const body = await request.json().catch(() => null);
  const response = body?.response as "accept" | "reject" | undefined;
  const deliveryId = typeof body?.deliveryId === "string" ? body.deliveryId : null;

  const mismatch = driverIdMismatch(auth.session, body?.driverId);
  if (mismatch) return mismatch;

  if (!offerId || !deliveryId || (response !== "accept" && response !== "reject")) {
    return NextResponse.json({ error: "offerId, deliveryId and response ('accept'|'reject') are required" }, { status: 400 });
  }

  const pool = getDbPool();

  const offerRes = await pool.query(`select status, driver_id from booking_driver_offers where id = $1`, [offerId]);
  const offer = offerRes.rows[0];
  if (!offer) {
    return NextResponse.json({ error: "Offer not found" }, { status: 404 });
  }
  if (offer.driver_id !== driverId) {
    return NextResponse.json({ error: "This offer belongs to a different driver" }, { status: 403 });
  }
  if (offer.status !== "calling") {
    return NextResponse.json({ ok: false, reason: "already-resolved", status: offer.status });
  }

  if (response === "accept") {
    const result = await acceptOffer(pool, offerId, deliveryId, driverId, "Driver accepted in-app");
    if (!result.accepted) {
      return NextResponse.json({ ok: false, reason: "already-resolved" });
    }
    return NextResponse.json({ ok: true, status: "assigned", reference: result.reference });
  }

  await rejectOffer(pool, offerId, deliveryId, driverId, "rejected", "Declined in-app by driver");
  return NextResponse.json({ ok: true, status: "rejected" });
}
