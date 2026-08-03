import { twiml as Twiml } from "twilio";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { webhookUrl } from "@/lib/twilio/env";

export const runtime = "nodejs";

// holdUrl for the callee participant (see /api/voice/calls/[conferenceName]/hold)
// — Twilio fetches this and loops whatever TwiML it returns while the
// participant is on hold.
export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const vr = new Twiml.VoiceResponse();
  vr.say({ language: "en-AU" }, "Please hold, an agent will be right with you.");
  vr.pause({ length: 8 });
  // Twilio doesn't loop holdUrl TwiML on its own — redirect back to keep
  // this playing for as long as the participant stays on hold.
  vr.redirect(webhookUrl("/api/voice/hold-music"));

  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
