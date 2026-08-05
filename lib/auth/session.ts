import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

interface AgentSession {
  userId: string;
  email: string | null;
  isMasterAdmin: boolean;
}

// Authoritative check for admin-only API routes (impersonation, emergency
// clear, etc.) — mirrors lib/driver/auth.ts's requireDriverSession, but for
// the agent/master-admin side. Never trusts a client-supplied role claim;
// always re-reads profiles.role/is_master_admin for the caller's own id.
export async function requireAgentSession(): Promise<{ session: AgentSession } | { error: NextResponse }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: "Sign in required" }, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_master_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "agent") {
    return { error: NextResponse.json({ error: "This account isn't an operator account" }, { status: 403 }) };
  }

  return { session: { userId: user.id, email: user.email ?? null, isMasterAdmin: profile.is_master_admin === true } };
}

export function requireMasterAdmin(session: AgentSession): NextResponse | null {
  if (!session.isMasterAdmin) {
    return NextResponse.json({ error: "Master admin access required" }, { status: 403 });
  }
  return null;
}
