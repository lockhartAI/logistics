import { NextResponse } from "next/server";
import Twilio from "twilio";
import { createClient } from "@/lib/supabase/server";
import { missingVoiceSdkEnvVars, twilioEnv } from "@/lib/twilio/env";

export const runtime = "nodejs";

// Mints a short-lived Twilio Access Token for the browser softphone.
// Auth-gated by proxy.ts (this path is deliberately NOT in its Twilio
// webhook allowlist) and checked again here for defense in depth — only a
// signed-in agent gets a token, using their own identity. Drivers now have
// real Supabase sessions too (Phase 3.5), so the role check below is what
// actually keeps them off the softphone, not the mere presence of a session.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "agent") {
    return NextResponse.json({ error: "Only agent accounts can use the softphone" }, { status: 403 });
  }

  const missing = missingVoiceSdkEnvVars();
  if (missing.length > 0) {
    console.error(`[twilio] Cannot mint Access Token — missing env vars: ${missing.join(", ")}`);
    return NextResponse.json(
      {
        error: "Softphone isn't configured yet",
        detail: `Missing: ${missing.join(", ")}. Set these in .env.local (see .env.example) and configure a TwiML App in the Twilio Console with its Voice Request URL set to ${"{TWILIO_WEBHOOK_BASE_URL}"}/api/voice/agent-connect.`,
        missing,
      },
      { status: 503 }
    );
  }

  const identity = user.email ?? user.id;

  try {
    const { AccessToken } = Twilio.jwt;
    const { VoiceGrant } = AccessToken;

    const token = new AccessToken(twilioEnv.accountSid, twilioEnv.apiKeySid, twilioEnv.apiKeySecret, {
      identity,
      ttl: 3600,
    });
    token.addGrant(
      new VoiceGrant({
        outgoingApplicationSid: twilioEnv.twimlAppSid,
        incomingAllow: true,
      })
    );

    return NextResponse.json({ token: token.toJwt(), identity });
  } catch (err) {
    console.error("[twilio] Failed to mint Access Token", err);
    return NextResponse.json({ error: "Couldn't create a softphone session. Please try again." }, { status: 500 });
  }
}
