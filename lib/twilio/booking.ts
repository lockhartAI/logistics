import type { Pool } from "pg";
import { haversineKm } from "../geo";
import type { CallSession } from "./session";
import { logSystemEvent } from "./log";
import { offerNearestDriver } from "./dispatch";

export interface CreatedBooking {
  id: string;
  reference: string;
  driverOffered: boolean;
  exhaustedReason?: "no-candidates" | "call-errors" | "no-answer";
}

// Turns a fully-answered call session into a real booking: writes the
// delivery row (idempotent on inbound_call_sid, so a retried webhook can't
// double-book), logs it, then immediately starts the nearest-driver
// dispatch chain. Requires every field the IVR flow collects to be present
// — callers only reach this step after all of them have been gathered.
export async function createPhoneBooking(pool: Pool, session: CallSession): Promise<CreatedBooking> {
  if (
    session.pickupLat === null ||
    session.pickupLng === null ||
    session.destinationLat === null ||
    session.destinationLng === null ||
    !session.pickupText ||
    !session.destinationText ||
    !session.customerName ||
    !session.passengerCount
  ) {
    throw new Error("Call session is missing required booking fields");
  }

  const existing = await pool.query(`select id, reference from deliveries where inbound_call_sid = $1`, [session.callSid]);
  if (existing.rows.length > 0) {
    return { id: existing.rows[0].id, reference: existing.rows[0].reference, driverOffered: false };
  }

  const depotRes = await pool.query(`select id from depots order by created_at asc limit 1`);
  const depotId: string | undefined = depotRes.rows[0]?.id;
  if (!depotId) {
    throw new Error("No depot configured — run scripts/seed.mjs");
  }

  const distanceKm =
    Math.round(
      haversineKm(
        { lat: session.pickupLat, lng: session.pickupLng },
        { lat: session.destinationLat, lng: session.destinationLng }
      ) * 10
    ) / 10;

  const refRes = await pool.query(`select 'BKG-' || nextval('booking_reference_seq') as reference`);
  const reference: string = refRes.rows[0].reference;

  const insertRes = await pool.query(
    `insert into deliveries (
       reference, status, priority, depot_id, customer, caller_phone, source,
       pickup_address, pickup_suburb, pickup_lat, pickup_lng,
       destination_address, suburb, state, lat, lng,
       distance_km, requested_pickup_at, passenger_count, inbound_call_sid
     ) values (
       $1, 'incoming', 'standard', $2, $3, $4, 'phone',
       $5, $6, $7, $8,
       $9, $10, 'TAS', $11, $12,
       $13, now(), $14, $15
     )
     on conflict (inbound_call_sid) do nothing
     returning id, reference`,
    [
      reference,
      depotId,
      session.customerName,
      session.callerPhone,
      session.pickupText,
      session.pickupSuburb ?? "",
      session.pickupLat,
      session.pickupLng,
      session.destinationText,
      session.destinationSuburb ?? "",
      session.destinationLat,
      session.destinationLng,
      distanceKm,
      session.passengerCount,
      session.callSid,
    ]
  );

  let deliveryId: string;
  let bookingReference: string;
  if (insertRes.rows.length > 0) {
    deliveryId = insertRes.rows[0].id;
    bookingReference = insertRes.rows[0].reference;
  } else {
    // Lost a race against a retried webhook that inserted first.
    const raceRes = await pool.query(`select id, reference from deliveries where inbound_call_sid = $1`, [session.callSid]);
    deliveryId = raceRes.rows[0].id;
    bookingReference = raceRes.rows[0].reference;
    return { id: deliveryId, reference: bookingReference, driverOffered: false };
  }

  await pool.query(
    `insert into delivery_status_history (delivery_id, status, note) values ($1, 'incoming', $2)`,
    [deliveryId, `Phone booking received from ${session.callerPhone ?? "unknown caller"}`]
  );
  await logSystemEvent(pool, {
    eventType: "phone_booking_created",
    severity: "info",
    message: `New phone booking ${bookingReference} from ${session.callerPhone ?? "unknown caller"}`,
    deliveryId,
  });

  const outcome = await offerNearestDriver(pool, deliveryId, bookingReference, {
    lat: session.pickupLat,
    lng: session.pickupLng,
  });

  return { id: deliveryId, reference: bookingReference, driverOffered: outcome.offered, exhaustedReason: outcome.exhaustedReason };
}
