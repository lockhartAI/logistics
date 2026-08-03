import type { Pool } from "pg";

// In-progress IVR call state, keyed by Twilio CallSid. Keeping this in the
// database (rather than threading collected answers through TwiML action
// URLs) avoids unbounded query-string growth across a multi-step call and
// survives a webhook retry cleanly.
export interface CallSession {
  callSid: string;
  callerPhone: string | null;
  pickupText: string | null;
  pickupLat: number | null;
  pickupLng: number | null;
  pickupSuburb: string | null;
  destinationText: string | null;
  destinationLat: number | null;
  destinationLng: number | null;
  destinationSuburb: string | null;
  customerName: string | null;
  passengerCount: number | null;
  retryCount: number;
}

function mapRow(row: Record<string, unknown>): CallSession {
  return {
    callSid: row.call_sid as string,
    callerPhone: row.caller_phone as string | null,
    pickupText: row.pickup_text as string | null,
    pickupLat: row.pickup_lat !== null ? Number(row.pickup_lat) : null,
    pickupLng: row.pickup_lng !== null ? Number(row.pickup_lng) : null,
    pickupSuburb: row.pickup_suburb as string | null,
    destinationText: row.destination_text as string | null,
    destinationLat: row.destination_lat !== null ? Number(row.destination_lat) : null,
    destinationLng: row.destination_lng !== null ? Number(row.destination_lng) : null,
    destinationSuburb: row.destination_suburb as string | null,
    customerName: row.customer_name as string | null,
    passengerCount: row.passenger_count !== null ? Number(row.passenger_count) : null,
    retryCount: Number(row.retry_count),
  };
}

export async function getOrCreateSession(pool: Pool, callSid: string, callerPhone: string | null): Promise<CallSession> {
  const res = await pool.query(
    `insert into inbound_call_sessions (call_sid, caller_phone)
     values ($1, $2)
     on conflict (call_sid) do update set caller_phone = coalesce(excluded.caller_phone, inbound_call_sessions.caller_phone)
     returning *`,
    [callSid, callerPhone]
  );
  return mapRow(res.rows[0]);
}

export async function getSession(pool: Pool, callSid: string): Promise<CallSession | null> {
  const res = await pool.query(`select * from inbound_call_sessions where call_sid = $1`, [callSid]);
  return res.rows[0] ? mapRow(res.rows[0]) : null;
}

export async function updateSession(pool: Pool, callSid: string, fields: Partial<CallSession>): Promise<void> {
  const columns: Record<string, unknown> = {
    caller_phone: fields.callerPhone,
    pickup_text: fields.pickupText,
    pickup_lat: fields.pickupLat,
    pickup_lng: fields.pickupLng,
    pickup_suburb: fields.pickupSuburb,
    destination_text: fields.destinationText,
    destination_lat: fields.destinationLat,
    destination_lng: fields.destinationLng,
    destination_suburb: fields.destinationSuburb,
    customer_name: fields.customerName,
    passenger_count: fields.passengerCount,
    retry_count: fields.retryCount,
  };
  const entries = Object.entries(columns).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;

  const setClause = entries.map(([col], i) => `${col} = $${i + 2}`).join(", ");
  const values = entries.map(([, value]) => value);
  await pool.query(`update inbound_call_sessions set ${setClause} where call_sid = $1`, [callSid, ...values]);
}

export async function clearSessionAnswers(pool: Pool, callSid: string): Promise<void> {
  await pool.query(
    `update inbound_call_sessions
     set pickup_text = null, pickup_lat = null, pickup_lng = null, pickup_suburb = null,
         destination_text = null, destination_lat = null, destination_lng = null, destination_suburb = null,
         customer_name = null, passenger_count = null, retry_count = 0
     where call_sid = $1`,
    [callSid]
  );
}

export async function deleteSession(pool: Pool, callSid: string): Promise<void> {
  await pool.query(`delete from inbound_call_sessions where call_sid = $1`, [callSid]);
}
