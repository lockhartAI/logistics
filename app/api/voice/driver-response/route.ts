import { twiml as Twiml } from "twilio";
import { getDbPool } from "@/lib/db";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { acceptOffer, rejectOffer } from "@/lib/twilio/dispatch";

export const runtime = "nodejs";

// Handles the driver's keypad response to the "press 1 to accept, press 2
// to reject" prompt from /api/voice/driver-offer.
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
  const digits = params.Digits || null;

  const vr = new Twiml.VoiceResponse();

  if (!offerId || !deliveryId || !driverId) {
    vr.say({ language: "en-AU" }, "Sorry, there was a problem with this job offer.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  const pool = getDbPool();

  if (digits === "1") {
    await acceptOffer(pool, offerId, deliveryId, driverId, "Driver accepted via phone");
    vr.say({ language: "en-AU" }, "Thanks, job accepted. Drive safely.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  // Digits === "2", empty (actionOnEmptyResult), or anything unrecognized
  // are all treated as a rejection — the driver either declined or didn't
  // respond in time.
  await rejectOffer(
    pool,
    offerId,
    deliveryId,
    driverId,
    digits === "2" ? "rejected" : "no-answer",
    digits === "2" ? "Declined by driver" : "No response by driver"
  );

  vr.say({ language: "en-AU" }, digits === "2" ? "Okay, job declined. Goodbye." : "No response recorded. Goodbye.");
  vr.hangup();
  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
