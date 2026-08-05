import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { logSystemEvent } from "@/lib/twilio/log";
import { requireAgentSession, requireMasterAdmin } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireAgentSession();
  if ("error" in auth) return auth.error;
  const forbidden = requireMasterAdmin(auth.session);
  if (forbidden) return forbidden;

  const body = await request.json().catch(() => null);
  const driverId = typeof body?.driverId === "string" ? body.driverId : null;

  const pool = getDbPool();
  let driverName: string | null = null;
  if (driverId) {
    const current = await pool.query(`select name from drivers where id = $1`, [driverId]);
    driverName = current.rows[0]?.name ?? null;
  }

  await logSystemEvent(pool, {
    eventType: "admin_impersonation_ended",
    severity: "info",
    message: `${auth.session.email ?? "Master admin"} returned to master admin${driverName ? ` (was viewing as ${driverName})` : ""}`,
    driverId: driverId ?? null,
  });

  return NextResponse.json({ ok: true });
}
