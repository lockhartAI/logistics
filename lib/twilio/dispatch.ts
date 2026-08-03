import type { Pool } from "pg";
import { haversineKm } from "../geo";
import { twilioEnv, webhookUrl } from "./env";
import { getTwilioClient } from "./client";
import { logSystemEvent } from "./log";
import { toE164Au } from "./phone";
import { describeTwilioError } from "./error";

interface PickupPoint {
  lat: number;
  lng: number;
}

interface OfferOutcome {
  offered: boolean;
  driverId?: string;
  distanceKm?: number;
  // Distinguishes "genuinely no available drivers" from "drivers were
  // available but every outbound call attempt errored" — the latter means
  // there's a Twilio/config problem, not a fleet-availability problem, and
  // callers/operators should be told something different for each.
  exhaustedReason?: "no-candidates" | "call-errors" | "no-answer";
}

// Finds the nearest available driver not already offered this booking,
// atomically reserves them (UPDATE ... WHERE status = 'available' guards
// against two dispatch flows claiming the same driver), records the offer,
// and places the outbound "press 1 to accept" call. On any failure to
// reserve/call a candidate it releases them and tries the next-nearest,
// until a driver is successfully rung or the pool is exhausted.
export async function offerNearestDriver(
  pool: Pool,
  deliveryId: string,
  reference: string,
  pickup: PickupPoint
): Promise<OfferOutcome> {
  const excluded = await pool.query(`select driver_id from booking_driver_offers where delivery_id = $1`, [deliveryId]);
  const excludeIds: string[] = excluded.rows.map((r) => r.driver_id);

  const candidatesRes = await pool.query(
    `select id, name, phone, lat, lng
     from drivers
     where status = 'available' and lat is not null and lng is not null
       and id <> all($1::uuid[])
     order by name`,
    [excludeIds]
  );

  const candidates = candidatesRes.rows
    .map((row) => ({
      id: row.id as string,
      name: row.name as string,
      phone: row.phone as string | null,
      lat: Number(row.lat),
      lng: Number(row.lng),
    }))
    .sort((a, b) => haversineKm(pickup, a) - haversineKm(pickup, b));

  if (candidates.length === 0) {
    await pool.query(`update deliveries set status = 'searching' where id = $1 and status = 'incoming'`, [deliveryId]);
    await logSystemEvent(pool, {
      eventType: "no_drivers_available",
      severity: "warning",
      message: `No available drivers for ${reference} — manual dispatch required`,
      deliveryId,
    });
    return { offered: false, exhaustedReason: "no-candidates" };
  }

  let callPlacementFailures = 0;

  for (const candidate of candidates) {
    const claim = await pool.query(`update drivers set status = 'on-job' where id = $1 and status = 'available' returning id`, [
      candidate.id,
    ]);
    if (claim.rowCount === 0) continue; // lost the race to another dispatch — try next nearest

    const distanceKm = Math.round(haversineKm(pickup, candidate) * 10) / 10;
    const vehicleRes = await pool.query(`select id from vehicles where driver_id = $1`, [candidate.id]);
    const vehicleId: string | null = vehicleRes.rows[0]?.id ?? null;
    if (vehicleId) {
      await pool.query(`update vehicles set status = 'active' where id = $1`, [vehicleId]);
    }
    await pool.query(`update deliveries set status = 'searching' where id = $1`, [deliveryId]);

    const offerRes = await pool.query(
      `insert into booking_driver_offers (delivery_id, driver_id, sequence, distance_km, status)
       values ($1, $2, (select coalesce(max(sequence), 0) + 1 from booking_driver_offers where delivery_id = $1), $3, 'calling')
       returning id`,
      [deliveryId, candidate.id, distanceKm]
    );
    const offerId: string = offerRes.rows[0].id;

    async function releaseAndContinue(reason: string, severity: "info" | "warning" = "info") {
      await pool.query(`update booking_driver_offers set status = 'no-answer', responded_at = now() where id = $1`, [offerId]);
      // Never leave a driver stuck unavailable over a single failed call
      // attempt — always release them back to the pool immediately.
      await pool.query(`update drivers set status = 'available' where id = $1`, [candidate.id]);
      if (vehicleId) await pool.query(`update vehicles set status = 'available' where id = $1`, [vehicleId]);
      await logSystemEvent(pool, {
        eventType: "driver_offer_failed",
        severity,
        message: `Could not reach ${candidate.name} for ${reference} — ${reason}`,
        driverId: candidate.id,
        deliveryId,
      });
    }

    if (!candidate.phone) {
      callPlacementFailures++;
      await releaseAndContinue("no phone number on file", "warning");
      continue;
    }

    const dialNumber = toE164Au(candidate.phone);
    if (!dialNumber) {
      callPlacementFailures++;
      await releaseAndContinue(`phone number "${candidate.phone}" on file isn't a dialable Australian number`, "warning");
      continue;
    }

    if (!twilioEnv.accountSid || !twilioEnv.authToken || !twilioEnv.phoneNumber || !twilioEnv.webhookBaseUrl) {
      // Twilio isn't fully configured yet — this keeps the booking/driver
      // reservation logic locally testable without live credentials, while
      // still exercising the full nearest-driver escalation chain.
      await releaseAndContinue("Twilio not configured — skipping outbound call");
      continue;
    }

    try {
      await logSystemEvent(pool, {
        eventType: "driver_call_started",
        severity: "info",
        message: `Calling ${candidate.name} for ${reference} (${distanceKm} km away)`,
        driverId: candidate.id,
        deliveryId,
      });

      const call = await getTwilioClient().calls.create({
        to: dialNumber,
        from: twilioEnv.phoneNumber,
        url: webhookUrl(`/api/voice/driver-offer?offerId=${offerId}&deliveryId=${deliveryId}&driverId=${candidate.id}`),
        statusCallback: webhookUrl(`/api/voice/driver-status?offerId=${offerId}&deliveryId=${deliveryId}&driverId=${candidate.id}`),
        statusCallbackEvent: ["completed", "no-answer", "busy", "failed", "canceled"],
        statusCallbackMethod: "POST",
        timeout: 18,
      });
      await pool.query(`update booking_driver_offers set call_sid = $1 where id = $2`, [call.sid, offerId]);
      return { offered: true, driverId: candidate.id, distanceKm };
    } catch (err) {
      callPlacementFailures++;
      const detail = describeTwilioError(err);
      console.error(`[twilio] Failed to place outbound call to ${candidate.name} (${dialNumber}):`, detail, err);
      await releaseAndContinue(`outbound call failed to initiate — ${detail}`, "warning");
    }
  }

  const allFailuresWerePlacementErrors = callPlacementFailures === candidates.length;
  await logSystemEvent(pool, {
    eventType: allFailuresWerePlacementErrors ? "driver_calls_failed" : "no_drivers_available",
    severity: "warning",
    message: allFailuresWerePlacementErrors
      ? `Could not place any outbound driver calls for ${reference} — check Twilio configuration (see the driver_offer_failed events above for the exact error)`
      : `All nearby drivers unavailable for ${reference} — manual dispatch required`,
    deliveryId,
  });
  return { offered: false, exhaustedReason: allFailuresWerePlacementErrors ? "call-errors" : "no-answer" };
}

// Called from the Gather (digit press) and call-status webhooks. Guards on
// status = 'calling' so whichever of the two arrives first "wins" the race
// and the other is a no-op — this is what makes the reject/no-answer path
// safe to trigger from two independent callback sources.
export async function resolveOfferOutcome(
  pool: Pool,
  offerId: string,
  outcome: "accepted" | "rejected" | "no-answer"
): Promise<boolean> {
  const res = await pool.query(
    `update booking_driver_offers set status = $2, responded_at = now() where id = $1 and status = 'calling' returning driver_id, delivery_id`,
    [offerId, outcome]
  );
  return (res.rowCount ?? 0) > 0;
}

interface AcceptResult {
  accepted: boolean;
  reference?: string;
}

// Shared by the phone IVR's "press 1" handler (app/api/voice/driver-response)
// and the driver app's in-app Accept button (app/api/driver/offers/[offerId]/respond)
// — same outcome regardless of which surface the driver responds from.
export async function acceptOffer(pool: Pool, offerId: string, deliveryId: string, driverId: string, note: string): Promise<AcceptResult> {
  const won = await resolveOfferOutcome(pool, offerId, "accepted");
  if (!won) return { accepted: false };

  const vehicleRes = await pool.query(`select id from vehicles where driver_id = $1`, [driverId]);
  const vehicleId: string | null = vehicleRes.rows[0]?.id ?? null;
  await pool.query(`update deliveries set driver_id = $1, vehicle_id = $2, status = 'assigned' where id = $3`, [
    driverId,
    vehicleId,
    deliveryId,
  ]);
  const refRes = await pool.query(`select reference from deliveries where id = $1`, [deliveryId]);
  const reference: string = refRes.rows[0]?.reference ?? deliveryId;
  await pool.query(`insert into delivery_status_history (delivery_id, status, note) values ($1, 'assigned', $2)`, [deliveryId, note]);
  await logSystemEvent(pool, {
    eventType: "driver_accepted",
    severity: "info",
    message: `Driver accepted ${reference}`,
    driverId,
    deliveryId,
  });
  return { accepted: true, reference };
}

// Shared by the phone IVR's "press 2 / no answer" handling and the driver
// app's in-app Reject button — releases the driver/vehicle and escalates to
// the next-nearest available driver, same as a phone rejection would.
export async function rejectOffer(
  pool: Pool,
  offerId: string,
  deliveryId: string,
  driverId: string,
  outcome: "rejected" | "no-answer",
  logMessage: string
): Promise<void> {
  const won = await resolveOfferOutcome(pool, offerId, outcome);
  if (!won) return;

  const vehicleRes = await pool.query(`select id from vehicles where driver_id = $1`, [driverId]);
  const vehicleId: string | null = vehicleRes.rows[0]?.id ?? null;
  await pool.query(`update drivers set status = 'available' where id = $1`, [driverId]);
  if (vehicleId) await pool.query(`update vehicles set status = 'available' where id = $1`, [vehicleId]);

  const refRes = await pool.query(`select reference, pickup_lat, pickup_lng from deliveries where id = $1`, [deliveryId]);
  const delivery = refRes.rows[0];
  if (!delivery) return;

  await logSystemEvent(pool, {
    eventType: outcome === "rejected" ? "driver_rejected" : "driver_no_answer",
    severity: "info",
    message: `${logMessage} for ${delivery.reference} — trying next nearest`,
    driverId,
    deliveryId,
  });
  await offerNearestDriver(pool, deliveryId, delivery.reference, {
    lat: Number(delivery.pickup_lat),
    lng: Number(delivery.pickup_lng),
  });
}
