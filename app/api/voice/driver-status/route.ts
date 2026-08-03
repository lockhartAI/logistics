import { getDbPool } from "@/lib/db";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { resolveOfferOutcome, offerNearestDriver } from "@/lib/twilio/dispatch";
import { logSystemEvent } from "@/lib/twilio/log";

export const runtime = "nodejs";

const FAILED_TO_CONNECT = new Set(["no-answer", "busy", "failed", "canceled"]);

// Twilio's statusCallback for the OUTBOUND driver call. Catches the case
// where the call never connects at all (phone off, busy, rings out) —
// /api/voice/driver-response only fires once the call is answered and the
// driver's Gather resolves, so this is the other half of "no answer".
// Guarded by resolveOfferOutcome's status = 'calling' check, so if the
// driver picked up and pressed a digit first, this callback is a no-op.
export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const url = new URL(request.url);
  const offerId = url.searchParams.get("offerId");
  const deliveryId = url.searchParams.get("deliveryId");
  const driverId = url.searchParams.get("driverId");
  const callStatus = params.CallStatus;

  if (!offerId || !deliveryId || !driverId || !FAILED_TO_CONNECT.has(callStatus)) {
    return new Response(null, { status: 204 });
  }

  const pool = getDbPool();
  const won = await resolveOfferOutcome(pool, offerId, "no-answer");
  if (won) {
    const vehicleRes = await pool.query(`select id from vehicles where driver_id = $1`, [driverId]);
    const vehicleId: string | null = vehicleRes.rows[0]?.id ?? null;
    await pool.query(`update drivers set status = 'available' where id = $1`, [driverId]);
    if (vehicleId) await pool.query(`update vehicles set status = 'available' where id = $1`, [vehicleId]);

    const refRes = await pool.query(`select reference, pickup_lat, pickup_lng from deliveries where id = $1`, [deliveryId]);
    const delivery = refRes.rows[0];
    if (delivery) {
      await logSystemEvent(pool, {
        eventType: "driver_no_answer",
        severity: "info",
        message: `Call ${callStatus} for ${delivery.reference} — trying next nearest driver`,
        driverId,
        deliveryId,
      });
      await offerNearestDriver(pool, deliveryId, delivery.reference, {
        lat: Number(delivery.pickup_lat),
        lng: Number(delivery.pickup_lng),
      });
    }
  }

  return new Response(null, { status: 204 });
}
