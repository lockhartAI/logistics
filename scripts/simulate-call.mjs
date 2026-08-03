// Simulates a full Twilio Voice call to the taxi-booking IVR against a
// running dev server, without needing to actually dial in. Works in both
// states:
//   - No TWILIO_AUTH_TOKEN configured: app/api/voice/** skips signature
//     validation entirely (development-only bypass, see lib/twilio/verify.ts).
//   - Real credentials configured: this script computes a genuine
//     X-Twilio-Signature using TWILIO_AUTH_TOKEN + TWILIO_WEBHOOK_BASE_URL,
//     the same way Twilio itself signs webhook requests, so it exercises
//     the real signature-verified code path (including real outbound
//     Twilio calls to drivers) rather than being rejected with 403.
//
// Usage: node scripts/simulate-call.mjs [baseUrl]
//   node scripts/simulate-call.mjs                       # http://localhost:3417
//   node scripts/simulate-call.mjs http://localhost:3000
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { Client } from "pg";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const baseUrl = process.argv[2] ?? "http://localhost:3417";
const callSid = `CAtest${Date.now()}`;
const callerPhone = "+61412000111";

const authToken = process.env.TWILIO_AUTH_TOKEN || "";
const webhookBaseUrl = (process.env.TWILIO_WEBHOOK_BASE_URL || "").replace(/\/+$/, "");

// Mirrors Twilio's own signing algorithm: base64(HMAC-SHA1(authToken, url +
// sorted "key" + "value" pairs concatenated)). See lib/twilio/verify.ts,
// which validates incoming requests the same way via twilio.validateRequest.
function signRequest(pathAndQuery, params) {
  const url = `${webhookBaseUrl}${pathAndQuery}`;
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return crypto.createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

async function post(pathAndQuery, form) {
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (authToken && webhookBaseUrl) {
    headers["X-Twilio-Signature"] = signRequest(pathAndQuery, form);
  }
  const res = await fetch(`${baseUrl}${pathAndQuery}`, {
    method: "POST",
    headers,
    body: new URLSearchParams(form).toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${pathAndQuery} -> HTTP ${res.status}\n${text}`);
  }
  const says = [...text.matchAll(/<Say[^>]*>([\s\S]*?)<\/Say>/g)].map((m) => m[1].trim());
  console.log(`\n→ POST ${pathAndQuery}`);
  for (const line of says) console.log(`  Say: "${line}"`);
  return text;
}

async function main() {
  console.log(`Simulating an inbound call to ${baseUrl} (CallSid ${callSid})`);

  await post("/api/voice/incoming", { CallSid: callSid, From: callerPhone, To: "+61300000000", CallStatus: "ringing" });

  await post("/api/voice/gather?step=pickup", {
    CallSid: callSid,
    SpeechResult: "14 Elizabeth Street, Hobart",
  });

  await post("/api/voice/gather?step=destination", {
    CallSid: callSid,
    SpeechResult: "Hobart Airport",
  });

  await post("/api/voice/gather?step=name", {
    CallSid: callSid,
    SpeechResult: "Jordan Test",
  });

  await post("/api/voice/gather?step=passengers", {
    CallSid: callSid,
    SpeechResult: "two",
  });

  await post("/api/voice/gather?step=confirm", {
    CallSid: callSid,
    Digits: "1",
  });

  console.log("\nCall simulation complete. Checking database state…\n");

  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const booking = await client.query(
      `select reference, status, source, customer, caller_phone, pickup_address, pickup_suburb,
              destination_address, suburb, distance_km, passenger_count, driver_id
       from deliveries where inbound_call_sid = $1`,
      [callSid]
    );
    console.log("Booking:", booking.rows[0] ?? "(none created)");

    if (booking.rows[0]) {
      const offers = await client.query(
        `select o.sequence, o.status, o.distance_km, d.name as driver_name
         from booking_driver_offers o join drivers d on d.id = o.driver_id
         join deliveries del on del.id = o.delivery_id
         where del.inbound_call_sid = $1
         order by o.sequence`,
        [callSid]
      );
      console.log("Driver offers:", offers.rows);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("\nSimulation failed:", err.message);
  process.exit(1);
});
