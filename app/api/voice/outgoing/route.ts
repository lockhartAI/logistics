import { twiml as Twiml } from "twilio";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { twilioEnv } from "@/lib/twilio/env";
import { toE164Au } from "@/lib/twilio/phone";

export const runtime = "nodejs";

// TwiML App Voice "Request URL" target for a simple, direct outgoing call
// from the Twilio Voice JS SDK (Device.connect({ params: { To } })) — Twilio
// itself POSTs here once the browser places the call, never the browser
// directly, so this is verified the same way as every other Twilio-invoked
// webhook in this app (see lib/twilio/verify.ts). No Twilio credentials are
// ever sent to or read by the browser: the SDK only holds a short-lived
// Access Token (see /api/voice/token), and TWILIO_PHONE_NUMBER/AUTH_TOKEN
// are read here, server-side, only.
export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const vr = new Twiml.VoiceResponse();

  const destination = params.To ? toE164Au(params.To) : null;
  const callerId = twilioEnv.phoneNumber || null;

  if (!destination) {
    vr.say({ language: "en-AU" }, "Sorry, that call couldn't be placed — the number wasn't recognised.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  if (!callerId) {
    vr.say({ language: "en-AU" }, "Sorry, outgoing calls aren't configured yet.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  const dial = vr.dial({ callerId });
  dial.number(destination);

  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
