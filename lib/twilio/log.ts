import type { Pool } from "pg";

export async function logSystemEvent(
  pool: Pool,
  params: {
    eventType: string;
    severity: "info" | "warning" | "critical";
    message: string;
    driverId?: string | null;
    deliveryId?: string | null;
  }
): Promise<void> {
  await pool.query(
    `insert into system_events (event_type, severity, message, driver_id, delivery_id)
     values ($1, $2, $3, $4, $5)`,
    [params.eventType, params.severity, params.message, params.driverId ?? null, params.deliveryId ?? null]
  );
}
