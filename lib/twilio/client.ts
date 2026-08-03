import Twilio from "twilio";
import { twilioEnv } from "./env";

let cached: ReturnType<typeof Twilio> | null = null;

// Lazily constructed so the app can build/boot with empty Twilio env vars —
// this only throws when a route actually tries to place a call.
export function getTwilioClient() {
  if (!twilioEnv.accountSid || !twilioEnv.authToken) {
    throw new Error("Twilio credentials are not configured (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)");
  }
  if (!cached) {
    cached = Twilio(twilioEnv.accountSid, twilioEnv.authToken);
  }
  return cached;
}
