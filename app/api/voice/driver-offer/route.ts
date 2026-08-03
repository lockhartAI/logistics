import { twiml as Twiml } from "twilio";
import { getDbPool } from "@/lib/db";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";

export const runtime = "nodejs";

// Twilio hits this when the OUTBOUND call to a candidate driver is
// answered (the `url` given to calls.create). Reads back the job and asks
// the driver to accept or reject it.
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

  const vr = new Twiml.VoiceResponse();

  if (!offerId || !deliveryId || !driverId) {
    vr.say({ language: "en-AU" }, "Sorry, there was a problem with this job offer.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  const pool = getDbPool();
  const res = await pool.query(
    `select o.distance_km, d.reference, d.pickup_suburb, d.pickup_address, d.suburb as destination_suburb
     from booking_driver_offers o
     join deliveries d on d.id = o.delivery_id
     where o.id = $1`,
    [offerId]
  );
  const job = res.rows[0];

  if (!job) {
    vr.say({ language: "en-AU" }, "Sorry, this job is no longer available.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  const gather = vr.gather({
    input: ["dtmf"],
    numDigits: 1,
    timeout: 12,
    actionOnEmptyResult: true,
    action: `/api/voice/driver-response?offerId=${offerId}&deliveryId=${deliveryId}&driverId=${driverId}`,
    method: "POST",
  });
  gather.say(
    { language: "en-AU" },
    `New job, reference ${job.reference}. Pickup at ${job.pickup_suburb || job.pickup_address}, ${
      job.distance_km
    } kilometres away, heading to ${job.destination_suburb}. Press 1 to accept, or press 2 to reject.`
  );
  vr.say({ language: "en-AU" }, "No response received. Goodbye.");
  vr.hangup();

  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
