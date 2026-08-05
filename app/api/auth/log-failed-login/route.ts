import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";

export const runtime = "nodejs";

// Called by the /login page after a failed signInWithPassword. There is no
// session at this point, so this uses the same DATABASE_URL pool as the
// pre-auth driver PWA routes (see lib/db.ts) rather than an RLS-scoped
// client. Only the attempted email is recorded — never the password.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.slice(0, 200) : "unknown";

  const pool = getDbPool();
  await logSystemEvent(pool, {
    eventType: "login_failed",
    severity: "warning",
    message: `Failed sign-in attempt for ${email}`,
  });

  return NextResponse.json({ ok: true });
}
