import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Called right after a successful supabase.auth.updateUser({ password }) —
// records that a password was changed, never the password itself. Actor is
// re-derived from the session, never trusted from the client.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  let driverId: string | null = null;
  if (profile?.role === "driver") {
    const { data: driverRow } = await supabase.from("drivers").select("id").eq("auth_user_id", user.id).maybeSingle();
    driverId = driverRow?.id ?? null;
  }

  const pool = getDbPool();
  await logSystemEvent(pool, {
    eventType: "password_changed",
    severity: "warning",
    message: `${user.email ?? "An account"} changed their password`,
    driverId,
  });

  return NextResponse.json({ ok: true });
}
