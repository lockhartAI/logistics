import { twiml as Twiml } from "twilio";
import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { webhookUrl } from "@/lib/twilio/env";
import { toE164Au } from "@/lib/twilio/phone";

export const runtime = "nodejs";

// TwiML App Voice "Request URL" — Twilio hits this the moment an agent's
// browser softphone places an outgoing call via Device.connect({ params }).
// Puts the agent's own leg into a fresh two-party conference; the callee
// leg is added separately once that conference actually starts (see
// /api/voice/agent-connect-started), so this only ever handles the agent
// side of the call.
export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const vr = new Twiml.VoiceResponse();

  const to = params.To;
  const conferenceName = params.ConferenceName;
  const dialNumber = to ? toE164Au(to) : null;

  if (!dialNumber || !conferenceName) {
    vr.say({ language: "en-AU" }, "Sorry, that call couldn't be placed — the number wasn't recognised.");
    vr.hangup();
    return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  const dial = vr.dial();
  dial.conference(
    {
      startConferenceOnEnter: true,
      endConferenceOnExit: true,
      statusCallback: webhookUrl(`/api/voice/agent-connect-started?to=${encodeURIComponent(dialNumber)}`),
      statusCallbackEvent: ["start"],
      statusCallbackMethod: "POST",
    },
    conferenceName
  );

  return new Response(vr.toString(), { headers: { "Content-Type": "text/xml" } });
}
