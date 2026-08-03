import { parseTwilioForm, verifyTwilioRequest } from "@/lib/twilio/verify";
import { getTwilioClient } from "@/lib/twilio/client";
import { twilioEnv } from "@/lib/twilio/env";
import { describeTwilioError } from "@/lib/twilio/error";

export const runtime = "nodejs";

// Conference statusCallback (event=start) from /api/voice/agent-connect —
// fires the instant the agent's leg has actually created the conference.
// That's the earliest safe moment to dial the callee in: adding them any
// earlier would race against a conference that doesn't exist yet.
//
// The callee is added with label "callee" (not derived from any call SID),
// which is what /api/voice/calls/[conferenceName]/hold later targets to
// put only the callee — never the agent — on hold.
export async function POST(request: Request) {
  const params = await parseTwilioForm(request);
  const valid = await verifyTwilioRequest(request, params);
  if (!valid) {
    return new Response("Invalid Twilio signature", { status: 403 });
  }

  const conferenceSid = params.ConferenceSid;
  const to = new URL(request.url).searchParams.get("to");

  if (!conferenceSid || !to) {
    return new Response(null, { status: 204 });
  }

  try {
    await getTwilioClient().conferences(conferenceSid).participants.create({
      to,
      from: twilioEnv.phoneNumber,
      label: "callee",
      earlyMedia: true,
      endConferenceOnExit: true,
    });
  } catch (err) {
    console.error(`[twilio] Failed to add callee ${to} to conference ${conferenceSid}:`, describeTwilioError(err), err);
  }

  return new Response(null, { status: 204 });
}
