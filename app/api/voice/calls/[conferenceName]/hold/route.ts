import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getTwilioClient } from "@/lib/twilio/client";
import { webhookUrl } from "@/lib/twilio/env";
import { describeTwilioError } from "@/lib/twilio/error";

export const runtime = "nodejs";

// Agent-triggered (Hold/Resume button in the SoftPhone UI) — kept behind
// the normal operator-auth gate in proxy.ts, unlike the Twilio webhooks
// above. Puts only the callee on hold (identified by the "callee" label
// set when they were added — see /api/voice/agent-connect-started), never
// the agent's own leg.
export async function POST(request: Request, { params }: { params: Promise<{ conferenceName: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "agent") {
    return NextResponse.json({ error: "Only agent accounts can control calls" }, { status: 403 });
  }

  const { conferenceName } = await params;
  const body = await request.json().catch(() => null);
  const hold = body?.hold;
  if (typeof hold !== "boolean") {
    return NextResponse.json({ error: "hold (boolean) is required" }, { status: 400 });
  }

  try {
    const client = getTwilioClient();
    const conferences = await client.conferences.list({ friendlyName: conferenceName, status: "in-progress", limit: 1 });
    const conference = conferences[0];
    if (!conference) {
      return NextResponse.json({ error: "That call has already ended." }, { status: 404 });
    }

    await client
      .conferences(conference.sid)
      .participants("callee")
      .update(hold ? { hold: true, holdUrl: webhookUrl("/api/voice/hold-music"), holdMethod: "POST" } : { hold: false });

    return NextResponse.json({ ok: true, hold });
  } catch (err) {
    const detail = describeTwilioError(err);
    console.error(`[twilio] Failed to ${hold ? "hold" : "unhold"} conference ${conferenceName}:`, detail, err);
    return NextResponse.json({ error: "Couldn't update the call. Please try again." }, { status: 500 });
  }
}
