import { twiml as Twiml } from "twilio";
import { getDbPool } from "@/lib/db";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { getOrCreateSession } from "@/lib/twilio/session";

export const runtime = "nodejs";

// First webhook Twilio hits when a call reaches the taxi line. Answers
// with TwiML and starts the multi-step speech IVR at the pickup question.
export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const callSid = params.CallSid;
  const from = params.From ?? null;

  const pool = getDbPool();
  await getOrCreateSession(pool, callSid, from);

  const vr = new Twiml.VoiceResponse();
  const gather = vr.gather({
    input: ["speech"],
    action: "/api/voice/gather?step=pickup",
    method: "POST",
    speechTimeout: "auto",
    language: "en-AU",
  });
  gather.say(
    { language: "en-AU" },
    "Thanks for calling Harbour City Cabs. Where would you like to be picked up from?"
  );
  vr.say({ language: "en-AU" }, "Sorry, we didn't catch that. Please call back to book your taxi. Goodbye.");
  vr.hangup();

  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
