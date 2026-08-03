import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

interface DriverSession {
  userId: string;
  driverId: string;
}

// Authoritative check for every /api/driver/** route: proxy.ts only
// ensures *some* session exists on these paths (see proxy.ts) — this is
// what actually confirms the caller is a signed-in driver, and resolves
// their own drivers.id from the session rather than trusting anything the
// client sends. Every route below uses the returned driverId for the
// actual write, never a client-supplied one.
export async function requireDriverSession(): Promise<{ session: DriverSession } | { error: NextResponse }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: "Sign in required" }, { status: 401 }) };
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "driver") {
    return { error: NextResponse.json({ error: "This account isn't a driver account" }, { status: 403 }) };
  }

  const { data: driverRow } = await supabase.from("drivers").select("id").eq("auth_user_id", user.id).maybeSingle();
  if (!driverRow) {
    return { error: NextResponse.json({ error: "No driver profile is linked to this account" }, { status: 403 }) };
  }

  return { session: { userId: user.id, driverId: driverRow.id } };
}

// If the request body names a driverId that doesn't match the session's
// own, that's either a stale client or a tamper attempt — reject clearly
// rather than silently substituting the session's value.
export function driverIdMismatch(session: DriverSession, requestedDriverId: unknown): NextResponse | null {
  if (typeof requestedDriverId === "string" && requestedDriverId !== session.driverId) {
    return NextResponse.json({ error: "You can only act on your own driver record" }, { status: 403 });
  }
  return null;
}
