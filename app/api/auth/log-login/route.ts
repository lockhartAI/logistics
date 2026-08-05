import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Called by the /login page right after a successful signInWithPassword.
// Never trusts anything from the client body — the actor and their role
// are re-derived here from the just-established session/profiles row, so
// this can't be used to forge a log entry for someone else.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_master_admin, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const pool = getDbPool();
  let driverId: string | null = null;
  if (profile?.role === "driver") {
    const { data: driverRow } = await supabase.from("drivers").select("id").eq("auth_user_id", user.id).maybeSingle();
    driverId = driverRow?.id ?? null;
  }

  const label = profile?.is_master_admin ? "Master admin" : profile?.role === "driver" ? "Driver" : "Agent";
  await logSystemEvent(pool, {
    eventType: profile?.role === "driver" ? "driver_login" : "admin_login",
    severity: "info",
    message: `${label} ${user.email ?? profile?.full_name ?? ""} signed in`.trim(),
    driverId,
  });

  return NextResponse.json({ ok: true });
}
